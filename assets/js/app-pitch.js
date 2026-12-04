// Control-room layer: what is happening now (signboard), SOP-guide / gate / camera notifications, and the Movement Control
// control room: WRD day, feasibility planner, TCV what-if, compliance board, readiness, BD regime, gates and cameras.
// Loaded after app-sop.js; wraps functions the same way the other layers do. All figures are synthetic unless a local client pack sets them.

const CFG = () => SIM.SOP_CFG;
const fmtDur2 = m => { m = Math.round(m); const h = Math.floor(Math.abs(m) / 60), mm = Math.abs(m) % 60; return (m < 0 ? '-' : '') + (h ? h + ' h ' : '') + mm + ' min'; };
const pct = (t, a, b) => Math.max(0, Math.min(100, (t - a) / (b - a) * 100));

/* ---------- notifications: SOP guide hints, gate log, camera sightings ---------- */
classify = (orig => function (P, e) {
  const base = { plan: P.id, bid: P.brigade.id, t: e.t, x: e.x, y: e.y };
  if (e.kind === 'hint') return Object.assign(base, { cat: 'brigade', sev: e.sev === 'amber' ? 'amber' : 'info', prio: e.sev === 'amber' ? 3 : 2, title: 'SOP guide · ' + P.name, body: e.text, chain: ['SOP guide', 'Movement Control'] });
  if (e.kind === 'gate') return Object.assign(base, { cat: 'convoy', sev: /finding/.test(e.text) ? 'amber' : 'info', prio: /finding/.test(e.text) ? 3 : 1, title: 'Gate log · ' + (e.gate || P.from), body: e.text, chain: ['Gate staff', 'Movement Control'] });
  if (e.kind === 'cam') return Object.assign(base, { cat: 'convoy', sev: 'info', prio: 1, title: 'Camera sighting · ' + P.name, body: e.text, chain: ['Camera operator', 'Movement Control'] });
  return orig(P, e);
})(classify);
logCat = (orig => function (e) { if (e.kind === 'gate' || e.kind === 'cam') return 'convoy'; if (e.kind === 'hint') return 'brigade'; return orig(e); })(logCat);

/* ---------- signboard: what is happening now, the SOP rule in force, the next SOP milestone ---------- */
function stageOf(P, now) {
  const T = TLof(P.id); const r = P.rules; const c = cstate(P, now); const pk = P.packets || [];
  const moveRule = r.speedLimit + ' km/h · 50 m between vehicles · ' + (pk[0] && pk[0].kind ? 'packet 1 fully under jammer cover, packet 2 jammers at head and tail, packet 3 (civil HMTs) after BD' : '1 jammer vehicle in every 3') + ' · no overtaking · no stops to pick up or drop off anyone';
  let ph, rule, watch, col = 'navy';
  if (T.postponed && now >= T.postponed.t) { ph = 'Movement postponed'; rule = 'No convoy may start after the ' + hm(r.cutoff) + ' cut-off. The convoy stands down at ' + P.from + ' and is re-planned.'; watch = 'Pickets withdrawn and counted back.'; col = 'grey'; }
  else if (c.cancelled) { ph = 'Cancelled — returning to ' + P.from; rule = 'Any non-technical incident cancels the movement at once; the last vehicle (2nd commander) leads the convoy back.'; watch = 'All vehicles back and counted; pickets withdrawn.'; col = 'red'; }
  else if (c.arrived) { ph = 'Movement closed at ' + P.to; rule = 'Pickets withdraw once the convoy is in; every picket and BD team is counted back to base.'; watch = 'Pickets coming back.'; col = 'green'; }
  else if (c.departed) { ph = 'On the move'; rule = moveRule + '.'; watch = 'Over-speed, overtaking, vehicles stopping, convoy split, gaps in jammer cover, closing after ' + hm(r.closeBy) + '.'; col = 'blue'; }
  else if (now < T.t0) { ph = 'Planned — waiting for first light'; rule = 'BD teams leave at first light; quadcopter surveillance of the route and picket sites before BD.'; watch = 'Sanction and pre-move actions complete.'; col = 'grey'; }
  else if (now < T.bdReady) { ph = now > r.bdClearBy ? 'Route clearance — LATE against ' + hm(r.bdClearBy) : 'Route clearance'; col = now > r.bdClearBy ? 'amber' : col; rule = 'BD parties clear in their category drill (searchers 20–30 m either side, scouts 50 m ahead); pickets go up on high ground as each stretch is cleared. Clear by ' + hm(r.bdClearBy) + '.'; watch = 'Slow areas, IED finds, BD / pickets late after ' + hm(r.bdClearBy) + '.'; }
  else { ph = T.dep > now + 60 && T.postponed ? 'Held — waiting for a BD team' : 'Ready — pre-move checks and release'; rule = 'EME tests every jammer; the convoy commander checks the SOP, briefs drivers and 2nd seaters and lines the convoy up; gate check by MP / FS staff. No move without a QRF.'; watch = 'Gate-check findings; departure after the ' + hm(P.movType === 'Emergency' ? r.qrfCutoff : r.cutoff) + ' cut-off.'; col = 'amber'; }
  const ms = [{ t: T.t0, l: 'BD teams leave' }, { t: r.bdClearBy, l: 'Route and pickets clear', sop: 1 }]
    .concat(P.movType === 'WRD' ? [{ t: r.wrdReadyBy, l: 'In the WRD ground', sop: 1 }] : [])
    .concat(T.postponed ? [] : [{ t: T.dep, l: 'Departure' }])
    .concat(P.movType === 'Emergency' ? [{ t: r.qrfCutoff, l: 'QRF cut-off', sop: 1 }] : [])
    .concat([{ t: r.cutoff, l: 'Cut-off: no convoy starts', sop: 1 }, { t: r.closeBy, l: 'Movement closed by', sop: 1 }]).filter(m => m.t != null).sort((a, b) => a.t - b.t);
  if (T.bdReady <= now) ms.forEach(m => { if (m.l === 'Route and pickets clear') m.met = true; }); if (c.departed) ms.forEach(m => { if (/^(In the WRD ground|Departure|Cut-off|QRF cut-off)/.test(m.l)) m.met = true; });
  const next = c.arrived || c.cancelled || (T.postponed && now >= T.postponed.t) ? null : ms.find(m => m.t > now && !m.met);
  return { ph, rule, watch, col, ms, next };
}
function signHTML(P, now) {
  const s = stageOf(P, now); const a = SIM.DAY0 + 120, b = SIM.DAY1 - 120;
  return '<section class="card2 signb sb-' + s.col + '"><div class="sg-h"><span class="sg-dot"></span><b>What is happening now</b><span class="sg-t">' + hm(now) + '</span></div>'
    + '<div class="sg-grid"><div><i>Now</i><b>' + esc(s.ph) + '</b></div><div><i>SOP in force</i><span>' + esc(s.rule) + '</span></div><div><i>Next SOP milestone</i>' + (s.next ? '<b>' + esc(s.next.l) + ' · ' + hm(s.next.t) + '</b><span>in ' + fmtDur2(s.next.t - now) + ' (simulated)</span>' : '<b>—</b>') + '</div><div><i>Watch for</i><span>' + esc(s.watch) + '</span></div></div>'
    + '<div class="sg-line">' + (() => { let last = -99; return s.ms.map(m => { const x = pct(m.t, a, b); const lab = x - last >= 7; if (lab) last = x; return '<span class="sg-m' + (m.sop ? ' sop' : '') + (m.t <= now || m.met ? ' done' : '') + '" style="left:' + x + '%" title="' + esc(m.l + ' · ' + hm(m.t)) + '">' + (lab ? '<em>' + hm(m.t) + '</em>' : '') + '</span>'; }).join(''); })() + '<span class="sg-now" style="left:' + pct(now, a, b) + '%"></span></div></section>';
}
convoyNowHTML = (orig => function (P, now, c) { return signHTML(P, now) + orig(P, now, c); })(convoyNowHTML);

// the far brigade's WRD ends the day halted at the Central Camp
cstate = (orig => function (P, now) { const c = orig(P, now); const T = TLof(P.id); if (P.script && P.script.forcedHalt && T && T.arrived && now >= T.arrived) { c.status = 'Night halt at ' + CFG().hub.label; c.col = 'amber'; } return c; })(cstate);

/* ---------- control room ---------- */
const CR = { tab: 'move', mvDay: null, tcv: 15, troops: 2000, pkt: 15, season: 'winter', cut: 0, halt: 40, obs: [] };
try { const t = localStorage.getItem('crTab'); if (t) CR.tab = t; } catch (e) {}
const CR_TABS = [['move', 'Movements'], ['wrd', 'WRD day'], ['feas', 'Feasibility'], ['tcv', 'TCV what-if'], ['comp', 'Compliance'], ['ready', 'Readiness'], ['bd', 'BD regime'], ['gate', 'Gates & cameras']];
const CR_HINT = {
  move: 'What moves each day: convoys, people (crew and leave party) and vehicles per brigade, from which base to where. Pick a day, or All days for the week.',
  wrd: 'One row per brigade WRD on ' + 'the WRD day' + '. Bars show BD clearance, waiting and the move; the gold line is each convoy’s own clock. The leave tracker follows the ~2000 people who go on leave with this WRD.',
  feas: 'Will each brigade close in daylight? Distance, BD time, the Central Camp halt and the cut-offs give a verdict and the latest safe start. Try summer, or a shorter BD time, to see what fixes the far brigade.',
  tcv: 'What the new rule (10 troops per TCV) costs against 15 per TCV: vehicles, jammer vehicles, packets, QRFs, convoy length and fuel — the figures for a request for relaxation.',
  comp: 'The 15 observations seen on the move. Counted automatically from GPS rules and gate checks as each convoy’s clock runs; the rest are logged here by movement-control staff.',
  ready: 'Jammers, EAP vehicles and dogs held by each brigade (fit only) against what the WRD day needs. Synthetic figures — set the real state in the local client pack.',
  bd: 'The BD regime: team categories and their drill, and every BD area on the planned routes with its category and clearance time.',
  gate: 'The movement-control organisation, the Central Camp now (convoys inside and average stay) and the gate and camera log as the clocks run.' };
function scopePlans(bid) { return S.plans.filter(P => !bid || P.brigade.id === bid); }
const wrdPlans = bid => scopePlans(bid).filter(P => P.movType === 'WRD' && P.date === CFG().wrdDay);
// ---------- Movements: what moves each day — convoys, people, leave party and vehicles, per brigade and from where to where
const mvDayKey = d => { const n = parseInt(String(d || '').split(' ')[1], 10); return [isNaN(n) ? 99 : n, d || '']; };
const mvDaySort = (a, b) => { const x = mvDayKey(a), y = mvDayKey(b); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0); };
function mvRow(P) {
  const st = P.stops || [], crew = (SIM.crewsOf(P.brigadeId).find(c => c.key === P.crewKey) || { members: [] }).members.length;
  const teams = SIM.teamsOf(P.brigadeId), leave = P.leaveN || 0;
  const bd = (P.units || []).reduce((a, u) => a + (((teams.find(t => t.key === u.teamKey) || {}).members) || []).length, 0);
  return { P, day: P.date || 'Not dated', from: (st[0] && st[0].name) || P.base || P.from || '', to: (st.length && st[st.length - 1].name) || P.to || '',
    crew, leave, people: crew + leave, veh: (P.vehicles && P.vehicles.length) || P.nVehicles || 0, bd, pk: (P.pickets || []).length };
}
function moveHTML(bid) {
  const all = scopePlans(bid).map(mvRow); if (!all.length) return '<p class="small muted">No sanctioned convoys yet. Plan one, or sanction a request, and it is counted here.</p>';
  const days = [...new Set(all.map(r => r.day))].sort(mvDaySort);
  if (CR.mvDay !== 'all' && !days.includes(CR.mvDay)) { const w = CFG().wrdDay; CR.mvDay = days.includes(w) ? w : days.reduce((a, d) => all.filter(r => r.day === d).length > all.filter(r => r.day === a).length ? d : a, days[0]); }
  const rows = CR.mvDay === 'all' ? all : all.filter(r => r.day === CR.mvDay);
  const sum = (rs, k) => rs.reduce((a, r) => a + r[k], 0), n = v => (v || 0).toLocaleString();
  const waiting = typeof sanQ !== 'undefined' ? sanQ.filter(q => q.status === 'pending' && (!bid || q.bid === bid) && (CR.mvDay === 'all' || (q.D && q.D.date) === CR.mvDay)).length : 0;
  let h = '<div class="cr-ctl mv-days">' + days.map(d => '<button data-mvd="' + esc(d) + '" class="' + (CR.mvDay === d ? 'on' : '') + '">' + esc(d) + '</button>').join('') + '<button data-mvd="all" class="' + (CR.mvDay === 'all' ? 'on' : '') + '">All days</button></div>';
  const tile = (l, v, s) => '<div class="mv-tile"><span>' + esc(l) + '</span><b>' + n(v) + '</b>' + (s ? '<i>' + esc(s) + '</i>' : '') + '</div>';
  h += '<div class="mv-tiles">' + tile('Convoys moving', rows.length, waiting ? waiting + ' waiting for sanction' : '') + tile('People moving', sum(rows, 'people'), n(sum(rows, 'crew')) + ' crew + ' + n(sum(rows, 'leave')) + ' leave')
    + tile('Leave party', sum(rows, 'leave'), 'going on leave') + tile('Vehicles', sum(rows, 'veh')) + tile('BD soldiers', sum(rows, 'bd'), 'clearing the routes') + tile('Pickets', sum(rows, 'pk'), 'posts on the routes') + '</div>';
  // from -> to, per brigade
  const fl = {}; for (const r of rows) { const k = r.P.brigade.id + '|' + r.from + '|' + r.to; const f = fl[k] || (fl[k] = { B: r.P.brigade, from: r.from, to: r.to, c: 0, crew: 0, leave: 0, people: 0, veh: 0, ids: [] }); f.c++; f.crew += r.crew; f.leave += r.leave; f.people += r.people; f.veh += r.veh; f.ids.push(r.P.id); }
  const flows = Object.values(fl).sort((a, b) => b.people - a.people);
  h += '<h3 class="mv-h">From → to</h3><table class="t"><thead><tr><th>Brigade</th><th>From</th><th>To</th><th class="num">Convoys</th><th class="num">Crew</th><th class="num">Leave</th><th class="num">People</th><th class="num">Vehicles</th><th>Convoys</th></tr></thead><tbody>'
    + flows.map(f => '<tr><td><b>' + esc(f.B.name) + '</b></td><td>' + esc(f.from) + '</td><td><b>' + esc(f.to) + '</b></td><td class="num">' + f.c + '</td><td class="num">' + n(f.crew) + '</td><td class="num">' + n(f.leave) + '</td><td class="num"><b>' + n(f.people) + '</b></td><td class="num">' + n(f.veh) + '</td><td class="small muted">' + esc(f.ids.join(', ')) + '</td></tr>').join('') + '</tbody></table>';
  // each convoy
  h += '<h3 class="mv-h">Convoys' + (CR.mvDay === 'all' ? '' : ' on ' + esc(CR.mvDay)) + '</h3><div class="cr-scroll"><table class="t"><thead><tr><th>Convoy</th><th>Brigade</th>' + (CR.mvDay === 'all' ? '<th>Day</th>' : '') + '<th>Departs</th><th>From → to</th><th>Type</th><th class="num">People</th><th class="num">Leave</th><th class="num">Vehicles</th><th>Cargo</th></tr></thead><tbody>'
    + rows.slice().sort((a, b) => mvDaySort(a.day, b.day) || a.P.dep - b.P.dep).map(r => '<tr data-mvp="' + esc(r.P.id) + '" class="mv-link"><td><b>' + esc(r.P.name) + '</b> <span class="small muted">' + esc(r.P.id) + '</span></td><td>' + esc(r.P.brigade.name) + '</td>' + (CR.mvDay === 'all' ? '<td>' + esc(r.day) + '</td>' : '')
      + '<td class="mono">' + hm(r.P.dep) + '</td><td>' + esc(r.from) + ' <b>→</b> ' + esc(r.to) + '</td><td>' + esc(r.P.movType || '') + '</td><td class="num">' + n(r.people) + '</td><td class="num">' + n(r.leave) + '</td><td class="num">' + n(r.veh) + '</td><td>' + esc(r.P.cargo || '') + '</td></tr>').join('') + '</tbody></table></div>';
  // the week
  if (days.length > 1) { const mx = Math.max(1, ...days.map(d => sum(all.filter(r => r.day === d), 'people')));
    h += '<h3 class="mv-h">The week</h3><div class="mv-week">' + days.map(d => { const rs = all.filter(r => r.day === d), p = sum(rs, 'people');
      return '<button data-mvd="' + esc(d) + '" class="mv-wd' + (CR.mvDay === d ? ' on' : '') + '"><b>' + esc(d) + '</b><span class="mv-bar"><i style="width:' + Math.round(p / mx * 100) + '%"></i></span><span class="small muted">' + rs.length + ' convoy' + (rs.length === 1 ? '' : 's') + ' · ' + n(p) + ' people · ' + n(sum(rs, 'leave')) + ' leave</span></button>'; }).join('') + '</div>'; }
  return h + '<div class="cr-note">Counts the sanctioned convoys that run in the simulator. People = the convoy crew plus the leave party it carries; BD teams clear the route and are counted on their own. Click a convoy to open it.</div>';
}
function crShell(bid) {
  return '<section class="panel crm" id="' + (bid ? 'crB' : 'crH') + '"><div class="ph"><div><h2>Control room' + (bid ? ' · ' + esc(BDE(bid).name) : ' · Movement Control') + '</h2><div class="phint">The movement SOP at work: what happens on the WRD day, whether it is feasible, what it needs and how well it is followed.</div></div></div>'
    + '<div class="cr-tabs">' + CR_TABS.map(([k, l]) => '<button data-crt="' + k + '" class="' + (CR.tab === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div><div class="cr-hint">ⓘ <span></span></div><div class="cr-body"></div></section>';
}
function crRender(el, bid, force) {
  const body = $('.cr-body', el); $('.cr-hint span', el).textContent = CR_HINT[CR.tab];
  $$('[data-crt]', el).forEach(b => b.classList.toggle('on', b.dataset.crt === CR.tab));
  const f = { move: moveHTML, wrd: wrdHTML, feas: feasHTML, tcv: tcvHTML, comp: compHTML, ready: readyHTML, bd: bdHTML, gate: gateHTML }[CR.tab];
  const h = f(bid); if (!force && body.dataset.h === h) return; body.dataset.h = h; body.innerHTML = h; crWire(el, bid);
}
function crMount(anchor, bid) {
  const id = bid ? 'crB' : 'crH'; const old = $('#' + id); if (old) old.remove(); if (!anchor) return;
  anchor.insertAdjacentHTML('afterend', crShell(bid)); const el = $('#' + id);
  $$('[data-crt]', el).forEach(b => b.onclick = () => { CR.tab = b.dataset.crt; try { localStorage.setItem('crTab', CR.tab); } catch (e) {} crRender(el, bid, true); });
  crRender(el, bid, true);
}
buildHome = (orig => function () { orig(); crMount($('#sanQh') || $('#kpis'), null); })(buildHome);
buildBdeHome = (orig => function (bid) { orig(bid); crMount($('#sanQb') || $('#bKpis'), bid); })(buildBdeHome);
// live tabs follow the convoy clocks
setInterval(() => { if (!['wrd', 'comp', 'gate'].includes(CR.tab)) return; for (const [id, sel] of [['crH', '#home'], ['crB', '#bdehome']]) { const el = $('#' + id); const pg = $(sel); if (el && pg && pg.classList.contains('on')) crRender(el, id === 'crB' ? BH.bid : null); } }, 1000);

/* ----- WRD day ----- */
const AX = [6 * 60, 17 * 60 + 30];
const axL = t => pct(t, AX[0], AX[1]);
function axisHTML(lines) { let h = '<div class="gx">'; for (let t = AX[0]; t <= AX[1]; t += 60) h += '<span style="left:' + axL(t) + '%">' + hm(t).slice(0, 2) + '</span>'; return h + lines.map(([t, l, c]) => '<i class="gl ' + (c || '') + '" style="left:' + axL(t) + '%" title="' + esc(l + ' ' + hm(t)) + '"></i>').join('') + '</div>'; }
function wrdHTML(bid) {
  const C = CFG(); const ps = wrdPlans(bid); const r = SIM.DEFAULT_RULES;
  if (!ps.length) return '<p class="small muted">No WRD planned for this brigade on ' + esc(C.wrdDay) + '.</p>';
  const lines = [[r.wrdReadyBy, 'In WRD grounds', 'g'], [r.bdClearBy, 'BD clear', 'g'], [r.qrfCutoff, 'QRF cut-off', 'a'], [r.cutoff, 'Cut-off', 'r'], [16 * 60, 'Last leave departures (winter)', 'a'], [r.wrdCloseBy, 'WRD closed', 'r']];
  let h = '<div class="wrd-pre"><b>' + esc(C.wrdDay) + ' · WRD day</b><span>Day before: heavy vehicles stopped from 15:00 · pre-WRD actions complete by 19:00 · curfew on the route and laterals</span><span>Today: in WRD grounds 10:00 · BD and pickets clear 10:30 · QRF cut-off 14:30 · cut-off 15:00 at the Central Camp and the Cantonment · WRD closed 16:30</span></div>';
  h += '<div class="gantt">' + axisHTML(lines);
  for (const P of ps) { const T = TLof(P.id); const now = tOf(P.id); const c = cstate(P, now); const hub = P.checkpoints.find(x => x.hub); const hubE = hub && T.events.find(e => e.kind === 'gate' && e.hubIn);
    const end = T.arrived || (T.cancel && T.cancel.back) || AX[1];
    h += '<div class="gr"><div class="gn"><a href="' + convoyHash(P) + '"><b>' + esc(P.brigade.name) + '</b> · ' + esc(P.name) + '</a><span>' + (hub ? 'via ' + esc(C.hub.label) : P.to === C.hub.name ? 'to ' + esc(C.hub.label) + ' (forced halt)' : 'bypasses ' + esc(C.hub.label)) + ' · ' + km(P.L) + ' km · ' + P.vehicles.length + ' veh · leave ' + (P.leaveN || 0) + '</span><span class="pill ' + c.col + '">' + esc(c.status.length > 34 ? c.status.slice(0, 33) + '…' : c.status) + '</span></div><div class="gb">'
      + '<i class="seg bd" style="left:' + axL(T.t0) + '%;width:' + (axL(T.bdReady) - axL(T.t0)) + '%" title="BD clearance ' + hm(T.t0) + '–' + hm(T.bdReady) + '"></i>'
      + (T.postponed ? '' : '<i class="seg wt" style="left:' + axL(T.bdReady) + '%;width:' + Math.max(0, axL(T.dep) - axL(T.bdReady)) + '%" title="Waiting / pre-move"></i><i class="seg mv' + (T.cancel ? ' cx' : '') + '" style="left:' + axL(T.dep) + '%;width:' + Math.max(0.5, axL(end) - axL(T.dep)) + '%" title="On the move ' + hm(T.dep) + '–' + hm(end) + '"></i>')
      + (hubE ? '<i class="hubm" style="left:' + axL(hubE.t) + '%" title="' + esc(C.hub.label + ' ' + hm(hubE.t)) + '"></i>' : '') + '<i class="nowm" style="left:' + axL(now) + '%" title="This convoy’s clock ' + hm(now) + '"></i></div></div>'; }
  h += '<div class="glg"><span><i class="seg bd"></i>BD clearance</span><span><i class="seg wt"></i>Pre-move / held</span><span><i class="seg mv"></i>On the move</span><span><i class="hubm"></i>' + esc(C.hub.label) + '</span><span><i class="nowm"></i>Clock now</span><span><i class="gl g"></i>SOP time</span><span><i class="gl r"></i>Cut-off / close</span></div></div>';
  // leave tracker
  const L = C.leave; const nb = bid ? 1 : SIM.BRIGADES.length; const tot = bid ? Math.round(L.total / SIM.BRIGADES.length) : L.total;
  const withW = ps.reduce((a, P) => a + (P.leaveN || 0), 0); const done = ps.reduce((a, P) => { const T = TLof(P.id); return a + (T.arrived && tOf(P.id) >= T.arrived && P.to === C.rear.name ? (P.leaveN || 0) : 0); }, 0);
  h += '<div class="leave"><div class="lv-h"><b>Leave articulation</b><span>about ' + tot + ' people for this WRD · committee, briefing and a field officer at the ' + esc(C.rear.label) + ' until all have gone</span></div><table class="t"><tr><th>Phase</th><th>When</th><th>Who</th><th class="num">People</th><th>Progress</th></tr>'
    + L.phases.map(([k, w, who, share]) => { const n = k === 'W' ? withW : Math.round(tot * share); const d = k === 'W' ? done : 0; return '<tr><td><b>' + k + '</b></td><td>' + esc(w) + '</td><td class="small">' + esc(k === 'W' ? 'Leave parties with the WRD convoys; emergencies only (max ' + L.emergPerBde * nb + ')' : who) + '</td><td class="num">' + n + '</td><td>' + (k === 'W' ? '<div class="prog"><i style="width:' + (n ? Math.round(d / n * 100) : 0) + '%;background:var(--green)"></i></div><span class="tiny muted">' + d + ' of ' + n + ' at the ' + esc(C.rear.label) + '</span>' : '<span class="tiny muted">from the ' + esc(C.rear.label) + ', 07:00–16:00, 60–70 an hour</span>') + '</td></tr>'; }).join('')
    + '</table><div class="tiny muted">Rules: no leave parties except with a WRD · no advance seat booking · no single hired vehicle for a group · ID deposited with the unit · move in daylight only · no one leaves the ' + esc(C.rear.label) + ' after 16:00 in winter (18:00 in summer) · returning soldiers reach it before last light.</div></div>';
  return h;
}

/* ----- feasibility planner ----- */
function feasRows(bid) {
  const C = CFG(); const ps = wrdPlans(bid); const fl = C.firstLight[CR.season];
  return ps.map(P => { const T = TLof(P.id); const r = P.rules; const close = CR.season === 'summer' ? Math.max(r.closeSummer, r.wrdCloseBy) : r.wrdCloseBy;
    // durations come from the simulated day itself: BD time, team return and release, drive (with checkpoint halts) and the time to the Central Camp
    const bdH = Math.max(60, (T.bdReady - T.t0) - CR.cut); const bdClr = fl + bdH; const rel = Math.max(15, (T.postponed ? T.postponed.dep : T.dep) - T.bdReady); const dep = Math.max(bdClr + rel, r.bdClearBy);
    const hub = P.checkpoints.find(x => x.hub); const hubEv = T.events.find(e => e.kind === 'gps' && hub && e.cp === hub.id); const forcedHub = P.to === C.hub.name;
    const v = r.speedLimit * 1000 / 60; const est = P.L / v * 1.35 + P.checkpoints.filter(x => !x.hub).reduce((a, x) => a + x.halt, 0);
    const drive = T.arrived ? T.arrived - T.dep - (hub ? hub.halt : 0) : est; const toHub = hub ? (hubEv ? hubEv.t - T.dep : hub.s / P.L * drive) : null;
    const hubIn = hub ? dep + toHub : forcedHub ? dep + drive : null; const hubOut = hub ? hubIn + CR.halt : null; const arr = dep + drive + (hub ? CR.halt : 0);
    let verdict, col; if ((hub && hubOut > r.cutoff) || (forcedHub && hubIn + CR.halt > r.cutoff)) { verdict = 'Forced halt at ' + C.hub.label; col = 'red'; } else if (forcedHub) { verdict = 'Reaches ' + C.hub.label + ' ' + hm(hubIn) + ' — can go on'; col = 'green'; } else if (arr > close) { verdict = 'Cannot close by ' + hm(close); col = 'red'; } else if (arr > close - 30) { verdict = 'Tight — closes ' + hm(arr); col = 'amber'; } else { verdict = 'Feasible — closes ' + hm(arr); col = 'green'; }
    const latest = Math.min(hub ? r.cutoff - toHub - CR.halt : forcedHub ? r.cutoff - drive - CR.halt : Infinity, close - drive - (hub ? CR.halt : 0));
    return { P, bdH, bdClr, dep, hubIn, hubOut, arr: forcedHub ? null : arr, close, verdict, col, latest, forcedHub }; });
}
function feasHTML(bid) {
  const rows = feasRows(bid); if (!rows.length) return '<p class="small muted">No WRD planned for this scope.</p>';
  const r = SIM.DEFAULT_RULES; const close = CR.season === 'summer' ? 18 * 60 : r.wrdCloseBy;
  let h = '<div class="cr-ctl"><label>Season <select id="fsSeason"><option value="winter" ' + (CR.season === 'winter' ? 'selected' : '') + '>Winter (first light ' + hm(CFG().firstLight.winter) + ', 4–5 h to move)</option><option value="summer" ' + (CR.season === 'summer' ? 'selected' : '') + '>Summer (first light ' + hm(CFG().firstLight.summer) + ', 6–8 h to move)</option></select></label>'
    + '<label>Shorten BD by <select id="fsCut">' + [0, 30, 60, 90, 120].map(m => '<option value="' + m + '" ' + (CR.cut === m ? 'selected' : '') + '>' + (m ? m + ' min' : 'nothing') + '</option>').join('') + '</select></label>'
    + '<label>' + esc(CFG().hub.label) + ' halt <select id="fsHalt">' + [20, 40, 60, 80].map(m => '<option value="' + m + '" ' + (CR.halt === m ? 'selected' : '') + '>' + m + ' min</option>').join('') + '</select></label></div>';
  h += '<div class="gantt">' + axisHTML([[r.bdClearBy, 'BD clear', 'g'], [r.cutoff, 'Cut-off', 'r'], [close, 'Close', 'r']]);
  for (const x of rows) h += '<div class="gr"><div class="gn"><b>' + esc(x.P.brigade.name) + '</b><span>' + km(x.P.L) + ' km · BD ' + fmtDur2(x.bdH) + ' · start by ' + (isFinite(x.latest) ? hm(x.latest) : '—') + '</span><span class="pill ' + x.col + '">' + esc(x.verdict) + '</span></div><div class="gb">'
    + '<i class="seg bd" style="left:' + axL(CFG().firstLight[CR.season]) + '%;width:' + (axL(x.bdClr) - axL(CFG().firstLight[CR.season])) + '%"></i>'
    + '<i class="seg mv' + (x.col === 'red' ? ' cx' : '') + '" style="left:' + axL(x.dep) + '%;width:' + Math.max(0.5, axL(x.arr || x.hubIn) - axL(x.dep)) + '%"></i>' + (x.hubIn ? '<i class="hubm" style="left:' + axL(x.hubIn) + '%"></i>' : '') + (isFinite(x.latest) ? '<i class="latest" style="left:' + axL(x.latest) + '%" title="Latest safe start ' + hm(x.latest) + '"></i>' : '') + '</div></div>';
  h += '<div class="glg"><span><i class="seg bd"></i>BD clearance from first light</span><span><i class="seg mv"></i>Move (red = not feasible)</span><span><i class="hubm"></i>' + esc(CFG().hub.label) + '</span><span><i class="latest"></i>Latest safe start</span></div></div>';
  const bad = rows.filter(x => x.col === 'red'); h += '<div class="cr-note">' + (bad.length ? '<b>' + bad.map(x => esc(x.P.brigade.name)).join(', ') + '</b> cannot complete a one-day WRD in ' + CR.season + ' with these settings. Options from the SOP: start BD earlier or shorten it, a shorter halt at the ' + esc(CFG().hub.label) + ', or plan a two-day WRD with a night halt.' : 'Every brigade closes in daylight with these settings.') + '</div>';
  return h;
}

/* ----- TCV what-if ----- */
function tcvCalc(per) {
  const R = CFG().readiness; const ids = Object.keys(R); const held = k => ids.reduce((a, i) => a + (R[i][k] || 0), 0);
  const kmAvg = (wrdPlans(null).reduce((a, P) => a + P.L, 0) / Math.max(1, wrdPlans(null).length)) / 1000 || 30;
  const tcv = Math.ceil(CR.troops / per); const jam = Math.ceil(tcv / 2); const pk1 = tcv + jam; const packets = Math.ceil(pk1 / CR.pkt);
  const qrf = packets * 3; const veh = pk1 + qrf; const lenKm = (veh * 50 + (packets - 1) * 300) / 1000; const pass = lenKm * 1000 / (40 * 1000 / 60);
  const fuel = Math.round((tcv * 30 + (jam + qrf) * 14) / 100 * kmAvg * 2);
  return { per, tcv, jam, pk1, packets, qrf, cdrs: packets, veh, lenKm, pass, fuel, kmAvg, heldTCV: held('TCV'), heldSD: held('SC') + held('DC'), heldJ: held('WB') - held('unfitWB') };
}
function tcvHTML() {
  const A = tcvCalc(10), B = tcvCalc(CR.tcv);
  const row = (l, a, b, hold, unit) => { const d = b - a; return '<tr><td>' + l + '</td><td class="num">' + a + (unit || '') + '</td><td class="num">' + b + (unit || '') + '</td><td class="num ' + (d < 0 ? 'good' : d > 0 ? 'bad' : '') + '">' + (d > 0 ? '+' : '') + (Math.round(d * 10) / 10) + (unit || '') + '</td><td class="num">' + (hold != null ? hold : '—') + '</td></tr>'; };
  return '<div class="cr-ctl"><label>Troops to move <input type="number" id="tfTroops" min="100" max="6000" step="100" value="' + CR.troops + '"></label><label>Troops per TCV <input type="range" id="tfPer" min="10" max="15" value="' + CR.tcv + '"> <b>' + CR.tcv + '</b></label><label>Max vehicles per packet <input type="number" id="tfPkt" min="8" max="30" value="' + CR.pkt + '"></label></div>'
    + '<table class="t"><tr><th>For one WRD</th><th class="num">10 per TCV (new rule)</th><th class="num">' + CR.tcv + ' per TCV</th><th class="num">Difference</th><th class="num">Held (division)</th></tr>'
    + row('TCVs', A.tcv, B.tcv, A.heldTCV) + row('Jammer vehicles for packet 1 (1 in 3)', A.jam, B.jam, A.heldJ + ' fit WB-300') + row('Packets', A.packets, B.packets) + row('QRF vehicles (3 S/D Cabins a packet)', A.qrf, B.qrf, A.heldSD + ' S/D Cabins') + row('Convoy / packet commanders', A.cdrs, B.cdrs)
    + row('Vehicles in the column', A.veh, B.veh) + row('Column length', Math.round(A.lenKm * 10) / 10, Math.round(B.lenKm * 10) / 10, null, ' km') + row('Time for the column to pass a point', Math.round(A.pass), Math.round(B.pass), null, ' min') + row('Fuel, both ways (' + Math.round(A.kmAvg) + ' km)', A.fuel, B.fuel, null, ' L') + '</table>'
    + '<div class="cr-note">' + (A.tcv > A.heldTCV ? '<b>Shortfall:</b> the 10-per-TCV rule needs ' + A.tcv + ' TCVs against ' + A.heldTCV + ' held. ' : '') + 'At ' + CR.tcv + ' per TCV the WRD needs <b>' + (A.tcv - B.tcv) + ' fewer TCVs, ' + (A.jam - B.jam) + ' fewer jammer vehicles, ' + (A.packets - B.packets) + ' fewer packets (and QRFs and commanders)</b>, a column ' + (Math.round((A.lenKm - B.lenKm) * 10) / 10) + ' km shorter and ' + (A.fuel - B.fuel) + ' L less fuel. The corps rule also asks for loopholes on the sides, tarpaulin cover against quadcopters and troops lying ready to fire.</div>';
}

/* ----- compliance board ----- */
const OBS = [['overload', 'Overloading of troops in vehicles', a => a.obs === 'overload'], ['jammer', 'Movement without proper jammer cover and QRF', null], ['helmet', 'Troops without helmets', a => a.obs === 'helmet'],
  ['speed', 'Over-speeding', a => a.cat === 'Over-speed'], ['overtake', 'Overtaking', a => a.cat === 'Overtaking'], ['halt', 'Convoy halted en route', a => /^(Vehicle stopped|Convoy stopped|1st commander stopped)$/.test(a.cat)],
  ['faulty', 'Faulty vehicle left without protection', null], ['pickup', 'Picking up / dropping off troops en route', a => /^Pick-up \/ drop-off/.test(a.cat)], ['sop', 'Convoy commander not ensuring the SOP before moving', null],
  ['lineup', 'Convoy not lined up in order in the ground', a => a.obs === 'lineup'], ['doors', 'Back doors not closed properly', a => a.obs === 'doors'], ['mpmed', 'WRD without MP / medical cover', a => a.obs === 'mpmed'],
  ['behave', 'Commander / officer misbehaving with movement-control staff', null], ['state', 'Brigade operations giving a wrong state to movement control', null], ['cutoff', 'Convoys trying to move after the cut-off', a => a.cat === 'Departure after cut-off']];
function obsOf(P) {
  const now = tOf(P.id); const T = TLof(P.id); const al = T.alerts.filter(a => a.t <= now).concat((S.live.alerts || []).filter(a => a.plan === P.id));
  const out = {}; for (const [k, , f] of OBS) { out[k] = f ? al.filter(f).length : 0; } for (const o of CR.obs) if (o.pid === P.id) out[o.key] = (out[o.key] || 0) + 1; return out;
}
function compHTML(bid) {
  const ps = scopePlans(bid); const cols = bid ? [BDE(bid)] : SIM.BRIGADES; const per = {}; for (const P of ps) per[P.id] = obsOf(P);
  const cell = (k, b) => ps.filter(P => P.brigade.id === b.id).reduce((a, P) => a + (per[P.id][k] || 0), 0);
  const tot = b => OBS.reduce((a, [k]) => a + cell(k, b), 0); const score = n => Math.max(0, 100 - n * 8);
  let h = '<table class="t comp"><tr><th>Observation during movement</th><th>Source</th>' + cols.map(b => '<th class="num">' + esc(b.name) + '</th>').join('') + '</tr>'
    + OBS.map(([k, l, f]) => '<tr><td>' + esc(l) + '</td><td class="tiny muted">' + (f ? (/obs/.test(f.toString()) ? 'Gate check' : 'GPS rule / report') : 'Logged by staff') + '</td>' + cols.map(b => { const n = cell(k, b); return '<td class="num' + (n ? ' bad' : '') + '">' + (n || '·') + '</td>'; }).join('') + '</tr>').join('')
    + '<tr class="tot"><td><b>SOP compliance score</b></td><td class="tiny muted">100 − 8 a finding</td>' + cols.map(b => { const s = score(tot(b)); return '<td class="num"><span class="pill ' + (s >= 85 ? 'green' : s >= 65 ? 'amber' : 'red') + '">' + s + '</span></td>'; }).join('') + '</tr></table>';
  const cmd = ps.map(P => { const n = Object.values(per[P.id]).reduce((a, b) => a + b, 0); return { P, n }; }).filter(x => x.n).sort((a, b) => b.n - a.n);
  h += '<div class="grid2 cr-2"><div><div class="sec-title">Convoy commanders with findings</div>' + (cmd.length ? '<table class="t">' + cmd.map(x => '<tr><td><a href="' + convoyHash(x.P) + '">' + esc(x.P.name) + '</a> <span class="faint">· ' + esc(x.P.date) + '</span></td><td>' + esc(x.P.cmd1) + '</td><td class="num"><span class="pill ' + (x.n > 2 ? 'red' : 'amber') + '">' + x.n + '</span></td></tr>').join('') + '</table>' : '<p class="small muted">None yet. Findings appear as the convoy clocks run.</p>') + '</div>'
    + '<div><div class="sec-title">Log an observation</div><div class="cr-log"><select id="obPid">' + ps.map(P => '<option value="' + P.id + '">' + esc(P.name + ' · ' + P.brigade.name) + '</option>').join('') + '</select><select id="obKey">' + OBS.map(([k, l]) => '<option value="' + k + '">' + esc(l) + '</option>').join('') + '</select><button class="tbtn primary" id="obAdd">Log it</button></div><p class="tiny muted">Logged at the convoy’s current clock and counted against its brigade and commander.</p></div></div>';
  return h;
}

/* ----- readiness ----- */
function readyHTML(bid) {
  const C = CFG(); const ids = bid ? [bid] : SIM.BRIGADES.map(b => b.id);
  const need = b => { const ps = S.plans.filter(P => P.brigade.id === b && P.date === C.wrdDay); const v = ps.flatMap(P => P.vehicles);
    const teams = new Map(); ps.forEach(P => P.units.forEach(u => teams.set(u.team.key, u.team.dogs || 0)));
    return { WB: v.filter(x => x.jammer === 'WB-300').length, MP: v.filter(x => x.jammer === 'MP-300').length + ps.reduce((a, P) => a + P.units.length, 0), SD: v.filter(x => x.type === 'S/D Cabin (EAP)').length + ps.length * 3, TCV: v.filter(x => x.type === 'TCV (EAP)').length, dogs: [...teams.values()].reduce((a, b) => a + b, 0) }; };
  const st = (n, h) => { const sp = h - n; return '<td class="num"><b>' + n + '</b> / ' + h + ' <span class="pill ' + (sp < 0 ? 'red' : sp < Math.max(2, h * 0.2) ? 'amber' : 'green') + '">' + (sp < 0 ? 'short ' + (-sp) : sp < Math.max(2, h * 0.2) ? 'tight' : 'ok') + '</span></td>'; };
  return '<table class="t"><tr><th>Brigade</th><th class="num">WB-300 fit</th><th class="num">MP-300 fit</th><th class="num">S/D Cabins (QRF + convoy)</th><th class="num">TCVs</th><th class="num">Dogs (AESD + TD)</th><th class="num">Under repair</th></tr>'
    + ids.map(b => { const R = C.readiness[b] || {}; const n = need(b); return '<tr><td><b>' + esc(BDE(b).name) + '</b><div class="tiny muted">needed on ' + esc(C.wrdDay) + ' / held</div></td>' + st(n.WB, R.WB - R.unfitWB) + st(n.MP, R.MP - R.unfitMP) + st(n.SD, R.SC + R.DC) + st(n.TCV, R.TCV) + st(n.dogs, R.AESD + R.TD) + '<td class="num">' + (R.unfitWB + R.unfitMP) + ' jammers</td></tr>'; }).join('')
    + '</table><div class="cr-note">MP-300 need counts one per BD party plus any fitted to convoy vehicles. Only WB-300 jammers are allowed on convoy vehicles; an MP-300 may be used for one vehicle.</div>';
}

/* ----- BD regime ----- */
function drillSVG(cat) {
  const C = SIM.BD_CATS[cat]; const dogs = C.dogs || 0; const sr = C.party.find(p => /Searcher/.test(p[0])); const nS = sr ? sr[1] : 2;
  const man = (x, y, c, l) => '<g><circle cx="' + x + '" cy="' + (y - 7) + '" r="3.2" fill="' + c + '"/><rect x="' + (x - 3) + '" y="' + (y - 4) + '" width="6" height="9" rx="2" fill="' + c + '"/><text x="' + x + '" y="' + (y + 15) + '" font-size="7" text-anchor="middle" fill="currentColor">' + l + '</text></g>';
  let s = '<svg viewBox="0 0 260 110" class="drill"><rect x="0" y="42" width="260" height="26" fill="#d5d7d3"/><line x1="0" y1="55" x2="260" y2="55" stroke="#fff" stroke-dasharray="8 6"/>'
    + '<ellipse cx="70" cy="55" rx="62" ry="50" fill="#1e8e3e" fill-opacity=".08" stroke="#1e8e3e" stroke-opacity=".6"/><ellipse cx="170" cy="55" rx="48" ry="44" fill="#1e8e3e" fill-opacity=".08" stroke="#1e8e3e" stroke-opacity=".6"/>'
    + '<rect x="18" y="47" width="26" height="16" rx="3" fill="#4b5320"/><text x="31" y="40" font-size="7" text-anchor="middle" fill="currentColor">' + (dogs ? 'Canine veh' : 'Veh') + '</text><rect x="70" y="47" width="26" height="16" rx="3" fill="#4b5320"/><text x="83" y="40" font-size="7" text-anchor="middle" fill="currentColor">Veh jammer</text>'
    + man(56, 58, '#188038', '2IC') + man(110, 58, '#d93025', 'Comd') + man(172, 58, '#1a4fa0', 'MP-300');
  const sp = [[160, 22], [188, 88], [150, 88], [195, 22]].slice(0, nS); sp.forEach(([x, y], i) => s += man(x, y, '#6b8e23', 'S' + (i + 1)));
  s += man(238, 14, '#f29900', 'Scout') + man(238, 98, '#f29900', 'Scout') + '<text x="205" y="8" font-size="7" fill="#b3261e">50 m</text><text x="128" y="20" font-size="7" fill="#b3261e">20–30 m</text>';
  for (let i = 0; i < dogs; i++) s += '<text x="' + (140 + i * 52) + '" y="' + (i ? 70 : 50) + '" font-size="12">🐕</text>';
  return s + '</svg>';
}
function bdHTML(bid) {
  const ps = scopePlans(bid); const rows = []; const cnt = { A: 0, 'B+': 0, B: 0, C: 0 };
  const seen = new Set(); for (const P of ps) { const T = TLof(P.id); for (const u of P.units) { const k = P.brigade.id + u.team.key + Math.round(u.a / 500) + Math.round(u.b / 500) + P.from; if (seen.has(k)) continue; seen.add(k); const rc = u.routeCat || u.team.cat; cnt[rc] = (cnt[rc] || 0) + 1; const ui = T.unitInfo && T.unitInfo[u.id]; rows.push({ P, u, rc, len: u.b - u.a, time: ui ? ui.tClear - ui.tArr : null }); } }
  let h = '<div class="cr-cards">' + SIM.CAT_ORDER.slice().reverse().map(c => { const C = SIM.BD_CATS[c]; return '<div class="bdc">' + drillSVG(c) + '<div>' + catPill(c) + ' <b>' + esc(C.zone) + '</b></div><div class="tiny">' + C.party.map(([r, n]) => n + '× ' + esc(r)).join(' · ') + '</div><div class="tiny muted">' + C.kit.length + ' items of equipment · ' + (C.dogs ? C.dogs + ' dogs' : 'no dogs') + '</div></div>'; }).join('') + '</div>';
  h += '<div class="cr-note">Cardinals: quarterly audit of BD routes against the threat · threat zones (HTZ / MTZ / LTZ) reviewed at formation level · teams and routes categorised by threat · quadcopter surveillance of route and picket sites before BD · regular inspection of BD equipment and BD training · monthly Part-I orders for BD teams.</div>';
  h += '<div class="sec-title">BD areas on the planned routes · ' + rows.length + ' areas (' + Object.entries(cnt).filter(([, n]) => n).map(([c, n]) => n + '× Cat ' + c).join(', ') + ')</div><div class="cr-scroll"><table class="t"><tr><th>Brigade</th><th>Convoy</th><th>Team</th><th>Area</th><th>Route cat</th><th class="num">Length</th><th class="num">Clearance time</th></tr>'
    + rows.slice(0, 60).map(x => '<tr><td>' + esc(x.P.brigade.name) + '</td><td><a href="' + convoyHash(x.P) + '">' + esc(x.P.name) + '</a> <span class="faint">' + esc(x.P.date) + '</span></td><td>' + esc(x.u.team.name) + ' ' + catPill(x.u.team.cat) + '</td><td class="num">km ' + km(x.u.a) + '–' + km(x.u.b) + '</td><td>' + catPill(x.rc) + '</td><td class="num">' + km(x.len) + ' km</td><td class="num">' + (x.time != null ? fmtDur2(x.time) : '—') + '</td></tr>').join('') + '</table></div>';
  return h;
}

/* ----- gates and cameras ----- */
function gateHTML(bid) {
  const C = CFG(); const ps = scopePlans(bid); const ev = []; const inCamp = []; let stays = [];
  for (const P of ps) { const T = TLof(P.id); const now = tOf(P.id); for (const e of T.events) if ((e.kind === 'gate' || e.kind === 'cam') && e.t <= now) ev.push({ P, e });
    const i = T.events.find(e => e.hubIn), o = T.events.find(e => e.hubOut); if (i && now >= i.t && (!o || now < o.t)) inCamp.push(P); if (o) stays.push(o.stay);
    if (P.to === C.hub.name && T.arrived && now >= T.arrived) inCamp.push(P); }
  ev.sort((a, b) => b.e.t - a.e.t || a.P.id.localeCompare(b.P.id));
  const avg = stays.length ? Math.round(stays.reduce((a, b) => a + b, 0) / stays.length) : 0;
  let h = '<div class="org"><div class="o1"><b>Movement Control (Div)</b><span>GSO-I Mov · GSO-II Mov · OC MP / FS</span></div><div class="o2"><div><b>Control room</b><span>Mov Con officer · signal and camera operators</span></div><div><b>Gates</b><span>Mov Con JCO, NCOs, MP, FS and EME staff</span></div><div><b>Cantonment / WRD ground</b><span>officer and JCO, MP, EME, signals</span></div><div><b>Bde Mov Con</b><span>OC: brigade major</span></div><div><b>Unit Mov Con</b><span>OC: second-in-command</span></div></div></div>';
  h += '<div class="grid2 cr-2"><div><div class="sec-title">' + esc(C.hub.label) + ' now</div><div class="kv3"><div><i>Convoys inside</i><b>' + inCamp.length + '</b><span>' + (inCamp.map(P => esc(P.name)).join(', ') || '—') + '</span></div><div><i>Average stay</i><b>' + (avg ? avg + ' min' : '—') + '</b><span>entry to exit at the gate</span></div><div><i>Cut-off</i><b>' + hm(SIM.DEFAULT_RULES.cutoff) + '</b><span>no convoy leaves the camp after it (QRF ' + hm(SIM.DEFAULT_RULES.qrfCutoff) + ')</span></div></div></div>'
    + '<div><div class="sec-title">Gate and camera log</div><div class="glog">' + (ev.length ? ev.slice(0, 40).map(({ P, e }) => '<div class="' + e.kind + (/finding/.test(e.text) ? ' bad' : '') + '"><span class="num">' + hm(e.t) + '</span><b>' + (e.kind === 'cam' ? '📷' : '⛩') + '</b><span>' + esc(e.text) + '</span></div>').join('') : '<p class="small muted">Nothing yet. Press Play: gate checks, camp entries and camera sightings appear here.</p>') + '</div></div></div>';
  return h;
}

/* ----- wiring ----- */
function crWire(el, bid) {
  const re = () => crRender(el, bid, true);
  $$('[data-mvd]', el).forEach(b => b.onclick = () => { CR.mvDay = b.dataset.mvd; re(); });
  $$('[data-mvp]', el).forEach(r => r.onclick = () => go('#/convoy/' + r.dataset.mvp)); const on = (id, fn, evn) => { const e = $('#' + id, el); if (e) e[evn || 'onchange'] = () => { fn(e); re(); }; };
  on('fsSeason', e => CR.season = e.value); on('fsCut', e => CR.cut = +e.value); on('fsHalt', e => CR.halt = +e.value);
  on('tfTroops', e => CR.troops = Math.max(100, Math.min(6000, +e.value || 2000))); on('tfPkt', e => CR.pkt = Math.max(8, Math.min(30, +e.value || 15)));
  const r = $('#tfPer', el); if (r) r.oninput = () => { CR.tcv = +r.value; re(); };
  const b = $('#obAdd', el); if (b) b.onclick = () => { const pid = $('#obPid', el).value, key = $('#obKey', el).value; CR.obs.push({ pid, key, t: tOf(pid) }); const P = plan(pid); const l = OBS.find(o => o[0] === key)[1];
    liveEvent(pid, 'Movement Control', 'Observation logged against ' + P.name + ' (' + P.cmd1 + '): ' + l + '.', { kind: 'brigade', toast: false }); showToast('Logged: ' + esc(l) + ' · ' + esc(P.name)); re(); };
}
