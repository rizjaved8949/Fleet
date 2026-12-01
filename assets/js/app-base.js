// Base screens: state, convoy screens, field terminals, planner, router and clock.
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hhmm = SIM.hhmm;
const km = m => (m / 1000).toFixed(1);
const RATE = 4; // simulated minutes per real second

/* ---------- state ---------- */
const S = { clk: {}, release: {}, cancel: {}, plans: [], TL: {}, acks: {}, live: null, liveAlerts: {}, role: 'sec', page: 'home', convoy: null, tab: 'now', openPk: null, logFilter: 'all', follow: false, planSeq: 1 };
function resetLive() { S.live = { events: [], alerts: [], steps: {}, closes: {}, progress: {}, inbox: [], route: {} }; S.liveAlerts = {}; S.acks = {}; }
function resetPlanLive(pid) { S.live.inbox = S.live.inbox.filter(x => x.plan !== pid); for (const k in S.live.route) if (k.startsWith(pid + ':')) delete S.live.route[k]; S.live.events = S.live.events.filter(e => e.plan !== pid); S.live.alerts = S.live.alerts.filter(a => a.plan !== pid); for (const k in S.live.steps) if (k.startsWith(pid + ':')) delete S.live.steps[k]; for (const k in S.live.progress) if (k.startsWith(pid + ':')) delete S.live.progress[k]; for (const k in S.live.closes) if (S.live.closes[k].plan === pid) delete S.live.closes[k]; for (const k in S.liveAlerts) if (S.liveAlerts[k].plan === pid) delete S.liveAlerts[k]; for (const k in S.acks) if (S.acks[k].plan === pid) delete S.acks[k]; }
const clk = pid => S.clk[pid] || (S.clk[pid] = { t: SIM.DAY0, playing: false });
const tOf = pid => clk(pid).t;
resetLive();
const plan = id => S.plans.find(p => p.id === id);
const TLof = id => S.TL[id];

/* ---------- derived queries ---------- */
function eventsOf(pid, now) { const T = TLof(pid); const a = T.events.filter(e => e.t <= now); const b = S.live.events.filter(e => e.plan === pid && e.t <= now); return a.concat(b).sort((x, y) => x.t - y.t); }
function isClosed(a, now) { const lc = S.live.closes[a.id]; if (lc && lc.t <= now) return lc; if (a.closedAt != null && a.closedAt <= now) return { t: a.closedAt, text: a.closeText }; return null; }
function alertsOf(pid, now) { const T = TLof(pid); const a = T.alerts.filter(x => x.t <= now); const b = S.live.alerts.filter(x => x.plan === pid && x.t <= now); const c = Object.values(S.liveAlerts).filter(x => x.plan === pid && x.t <= now); return a.concat(b, c).sort((x, y) => y.t - x.t); }
function openAlerts(pid, now) { return alertsOf(pid, now).filter(a => !isClosed(a, now)); }
// Acknowledgements are kept per level: the brigade and Movement Control each acknowledge for themselves.
function ackOf(a, lvl) { const k = S.acks[a.id]; return k && k[lvl]; }
function needsAck(a, lvl) { lvl = lvl || 'sec'; if (a.sev !== 'red') return false; if (lvl === 'bde' && a.level === 'brigade') return false; return !ackOf(a, lvl); }
function unackedRed(pid, now, lvl) { return alertsOf(pid, now).filter(a => needsAck(a, lvl)); }
function stepOf(pid, ent, now) { const T = TLof(pid); let k = 0; for (const s of (T.steps[ent] || [])) if (s.t <= now && s.k > k) k = s.k; for (const s of (S.live.steps[pid + ':' + ent] || [])) if (s.t <= now && s.k > k) k = s.k; return k; }
function stepTimes(pid, ent, now) { const T = TLof(pid); const out = {}; for (const s of (T.steps[ent] || [])) if (s.t <= now && (out[s.k] === undefined || s.t < out[s.k])) out[s.k] = s.t; for (const s of (S.live.steps[pid + ':' + ent] || [])) if (s.t <= now && (out[s.k] === undefined || s.t < out[s.k])) out[s.k] = s.t; return out; }
function lastReportOf(pid, pk, now) { let t = null; for (const e of eventsOf(pid, now)) if (e.ent === pk.id && (e.kind === 'routine' || e.kind === 'report' || e.kind === 'live')) t = e.t; const st = stepTimes(pid, pk.id, now); if (st[3] !== undefined && (t === null || st[3] > t)) t = st[3]; return t; }
const PK_STEPS = SIM.PK_STEPS;
const U_STEPS = SIM.UNIT_STEPS;
function clearedUpTo(P, u, now) { const T = TLof(P.id); let s = u.a; if (stepOf(P.id, u.id, now) >= 3) return u.b; for (const p of (T.progress[u.id] || [])) if (p.t <= now && p.s > s) s = p.s; for (const p of (S.live.progress[P.id + ':' + u.id] || [])) if (p.t <= now && p.s > s) s = p.s; return Math.min(s, u.b); }
function lastUpdateOf(P, entId, now) { const ev = eventsOf(P.id, now).filter(e => e.ent === entId); return ev.length ? ev[ev.length - 1] : null; }
function picketStatus(P, pk, now) {
  const k = stepOf(P.id, pk.id, now); const al = openAlerts(P.id, now).find(a => a.pk === pk.id || (a.ent === pk.id));
  if (al && al.sev === 'red') return { k, label: al.title, col: 'red' };
  if (k === 3) { const lr = lastReportOf(P.id, pk, now); const over = lr === null ? 0 : now - lr; if (over > P.rules.reportEvery + 5) return { k, label: 'No report for ' + Math.floor(over) + ' min', col: 'amber', over, lr }; return { k, label: 'In position · last report ' + (lr !== null ? hhmm(lr) : '—'), col: 'green', lr }; }
  return { k, label: PK_STEPS[k], col: k === 0 ? 'grey' : k === 5 ? 'grey' : k === 4 ? 'navy' : 'blue' };
}

/* convoy state */
const C0 = T => T.cancel.t;
function cstate(P, now) {
  const T = TLof(P.id); const n = P.vehicles.length; const lead = T.tracks[P.id + ':V1'];
  const departed = now >= T.dep; const fix = lead.lastFix(now); const stale = departed && now - fix > 1.5 && (T.arrived === null || fix < T.arrived);
  const tq = stale ? fix : now; const sL = departed ? T.sOf(0, tq) : 0, sT = departed ? T.sOf(n - 1, tq) : 0;
  const arrived = T.arrived !== null && now >= T.arrived; const speed = departed && !arrived ? Math.abs(T.sOf(0, tq) - T.sOf(0, tq - 1)) * 0.06 : 0;
  const cpAt = P.checkpoints.find(c => Math.abs(c.s - sL) < 260);
  const ent = [{ s: 0, name: P.from }].concat(P.checkpoints.map(c => ({ s: c.s, name: c.id + ' ' + c.name })), P.pickets.map(p => ({ s: p.s, name: p.name })), [{ s: P.L, name: P.to }]).sort((a, b) => a.s - b.s);
  let prev = ent[0], next = ent[ent.length - 1]; for (const e of ent) { if (e.s <= sL + 1) prev = e; } for (const e of ent) { if (e.s > sL + 1) { next = e; break; } }
  const nextCP = P.checkpoints.find(c => c.s > sL + 5) || { id: 'RP', name: P.to, s: P.L };
  let eta = null; if (departed && !arrived && !(T.cancel && now >= T.cancel.t)) { let m = 0; for (let s = sL; s < nextCP.s; s += 200) m += Math.min(200, nextCP.s - s) / (MAPENG.SPEEDCLS[SIM.atS(P.route, P.S, s).cls] * 1000 / 60); eta = now + m; }
  const C = T.cancel && now >= C0(T) ? T.cancel : null; const backed = C && C.back && now >= C.back;
  const stopped = departed && !arrived && !backed && speed < 1;
  const hold = T.events.find(e => e.kind === 'decision' && e.t <= now) && openAlerts(P.id, now).some(a => a.cat === 'Suspicious object');
  let status, col;
  if (!departed) { const ks = P.units.map(u => stepOf(P.id, u.id, now)); if (now < T.t0) { status = 'Planned'; col = 'grey'; } else if (ks.some(k => k < 3)) { status = 'BD teams clearing: ' + ks.filter(k => k >= 3).length + ' of ' + ks.length + ' areas clear'; col = 'navy'; } else if (ks.some(k => k < 6)) { status = 'Route cleared · units returning'; col = 'navy'; } else { status = 'Ready to leave the brigade'; col = 'blue'; } }
  else if (C) { const allBack = P.pickets.every(pk => stepOf(P.id, pk.id, now) >= 5); status = backed ? (allBack ? 'Cancelled — all back' : 'Cancelled — back at the brigade') : 'CANCELLED — returning to ' + P.from; col = backed ? 'grey' : 'red'; }
  else if (arrived) { const allBack = P.pickets.every(pk => stepOf(P.id, pk.id, now) >= 5); status = allBack ? 'Complete — all teams back' : 'Arrived · teams returning'; col = allBack ? 'grey' : 'green'; }
  else if (stale) { status = 'Position not updating'; col = 'grey'; }
  else if (stopped && cpAt) { status = hold ? 'Waiting at ' + cpAt.id + ' (told to wait)' : 'Halted at ' + cpAt.id; col = hold ? 'amber' : 'blue'; }
  else if (stopped) { status = 'Stopped at km ' + km(sL); col = 'red'; }
  else { status = 'On the move'; col = 'green'; }
  if (C) { eta = backed ? null : C.back; }
  return { departed, arrived: arrived || !!backed, backed: !!backed, cancelled: C, stale, fix, sL, sT, speed, prev, next, nextCP, eta, status, col, stopped, cpAt, n };
}
function planStatus(P, now, lvl) { const c = cstate(P, now); const red = unackedRed(P.id, now, lvl).length; const open = openAlerts(P.id, now).filter(a => a.sev === 'red').length; return Object.assign(c, { red, openRed: open }); }

/* ---------- telemetry helpers ---------- */
function teleOf(P, i, now) { const T = TLof(P.id); const tv = T.veh[i]; const m = clamp(Math.floor(now - SIM.DAY0), 0, tv.spd.length - 1); const v = P.vehicles[i]; return { spd: tv.spd[m], fuel: tv.fuel[m], fuelL: tv.fuel[m] * v.tankL / 100, odo: tv.odo[m], events: tv.events.filter(e => e.t <= now) }; }
function stopsOf(P, now) { const T = TLof(P.id); return (T.stops || []).filter(s => s.t0 <= now).map(s => Object.assign({}, s, { open: s.t1 > now, dur: Math.round(Math.min(s.t1, now) - s.t0) })); }
function peopleCount(P) { const crew = P.vehicles.reduce((a, v) => a + (v.crew || 2), 0); const team = P.units.reduce((a, u) => a + u.team.members.length, 0); return { crew, team, total: crew + team }; }
function memberWhere(P, m, now) { const pkid = P.pickedOn && P.pickedOn[m.id]; if (pkid) { const k = stepOf(P.id, pkid, now); const pk = P.pickets.find(x => x.id === pkid); return k >= 5 ? 'Back from ' + pk.name : k >= 2 ? 'On ' + pk.name : 'With the team (for ' + pk.name + ')'; } return 'With the team'; }

/* ---------- live rules (evaluated on the current time) ---------- */
function liveRules() {
  for (const P of S.plans) {
    const T = TLof(P.id); if (!T) continue; const r = P.rules; const now = tOf(P.id);
    // R6: picket report overdue (needs the principal's reports, so evaluated live)
    for (const pk of P.pickets) {
      const k = stepOf(P.id, pk.id, now); const lr = lastReportOf(P.id, pk, now); const keyBase = P.id + ':R6:' + pk.id;
      const cur = Object.values(S.liveAlerts).find(a => a.key === keyBase && !a.closedAt);
      if (k === 3 && lr !== null && now - lr >= r.reportEvery * r.missedForAlert + 5) {
        if (!cur) { const id = keyBase + ':' + Math.round(lr); S.liveAlerts[id] = { id, key: keyBase, plan: P.id, t: lr + r.reportEvery * r.missedForAlert + 5, sev: 'red', src: 'Report rule', level: 'gps', unit: pk.unit, cat: 'Picket not reporting', title: pk.name + ': no report for ' + (r.reportEvery * r.missedForAlert + 5) + ' minutes', body: pk.name + ' (' + pk.members.length + (pk.members.length === 1 ? ' person' : ' persons') + ', ' + (P.units.find(u => u.id === pk.unit) || {}).name + ') last reported at ' + hhmm(lr) + '. Reports are due every ' + r.reportEvery + ' minutes. The brigade should call the picket.', x: pk.x, y: pk.y, s: pk.s, pk: pk.id }; }
      } else if (cur && (k !== 3 || now - lr < r.reportEvery * r.missedForAlert + 5)) { cur.closedAt = now; cur.closeText = k === 3 ? pk.name + ' reported again at ' + hhmm(lr) + '.' : pk.name + ' withdrawn.'; }
    }
    // R9: convoy approaching an open red item that lies ahead on its route
    const c = cstate(P, now);
    if (c.departed && !c.arrived && !c.cancelled) {
      for (const a of openAlerts(P.id, now)) { if (a.sev !== 'red' || a.s == null || a.src === 'GPS rule' || a.src === 'Report rule' || a.key) continue; const key = P.id + ':R9:' + a.id; const ahead = a.s - c.sL; const exist = S.liveAlerts[key];
        if (ahead > 150 && ahead < r.approachKm * 1000) { if (!exist) S.liveAlerts[key] = { id: key, plan: P.id, t: now, sev: 'red', src: 'GPS rule', cat: 'Approaching a reported problem', title: P.name + ' is ' + km(ahead) + ' km from an open report: ' + a.cat, level: 'gps', body: 'The convoy is heading towards the place of report "' + a.cat + '" (' + hhmm(a.t) + ', km ' + km(a.s) + '), which is still open.', x: a.x, y: a.y, s: a.s, ref: a.id }; }
        else if (exist && !exist.closedAt && ahead <= 150) { exist.closedAt = now; exist.closeText = 'Convoy has passed the spot.'; } }
      for (const k in S.liveAlerts) { const la = S.liveAlerts[k]; if (la.plan === P.id && la.ref && !la.closedAt) { const ref = alertsOf(P.id, now).find(x => x.id === la.ref); if (!ref || isClosed(ref, now)) { la.closedAt = now; la.closeText = 'The report was closed by the principal.'; } } }
    }
  }
}

/* ---------- live actions (principal page and acknowledgements) ---------- */
function ack(aid, pid, lvl) { lvl = lvl || 'sec'; const k = S.acks[aid] = S.acks[aid] || { plan: pid }; if (k[lvl]) return; k[lvl] = { t: tOf(pid) }; render(true); }
// Standing rule: any non-technical incident reported while the convoy is moving cancels it; it turns round and goes back.
const isReportLevel = a => ['unit', 'convoy', 'picket', 'brigade'].includes(a.level);
function cancelCats(P) { return (P.rules && P.rules.cancelOn) || SIM.CANCEL_ON; }
function maybeCancel(pid, cat, sev) {
  const P = plan(pid); const T = TLof(pid); const now = tOf(pid); if (sev !== 'red' || !cancelCats(P).includes(cat)) return false;
  const c = cstate(P, now); if (!c.departed || c.arrived || T.cancel) return false;
  S.cancel[pid] = { t: now + 0.5, reason: cat }; S.TL[pid] = SIM.buildTimeline(P, 0, S.release[pid], S.cancel[pid]);
  setTimeout(() => showToast('⚠ ' + esc(P.name) + ' CANCELLED (' + esc(cat) + '). It is turning back to ' + esc(P.from) + '.', true), 2700); return true;
}
function showToast(text, bad) { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); } t.innerHTML = text; t.classList.toggle('bad', !!bad); t.classList.add('on'); clearTimeout(showToast.h); showToast.h = setTimeout(() => t.classList.remove('on'), 2600); }
// The brigade releases the convoy by hand: the convoy's movement is recomputed from that moment.
function releaseConvoy(pid) { const P = plan(pid); const t = tOf(pid) + 1; S.release[pid] = t; S.TL[pid] = SIM.buildTimeline(P, 0, t, S.cancel[pid]); showToast('✓ ' + esc(P.name) + ' released. The convoy screen shows it now.'); render(true); }
function liveEvent(pid, by, text, o) { const e = Object.assign({ id: 'L' + (S.live.events.length + 1), plan: pid, t: tOf(pid), by, text, sev: 'info', kind: 'live' }, o || {}); S.live.events.push(e); if (o && o.toast !== false && ['live', 'convoy', 'progress', 'toConvoy', 'brigade'].includes(e.kind)) showToast('✓ Sent at ' + hhmm(e.t) + '. ' + (e.kind === 'toConvoy' ? 'The convoy can see it.' : e.kind === 'brigade' ? 'Movement Control can see it.' : 'The brigade and Movement Control can see it.')); return e; }
function liveStep(pid, ent, k, text, by) { const key = pid + ':' + ent; (S.live.steps[key] = S.live.steps[key] || []).push({ t: tOf(pid), k }); liveEvent(pid, by, text, { ent }); }
function liveProblem(pid, who, cat, note, where, sev) { sev = sev || 'red'; maybeCancel(pid, cat, sev); const id = 'LA' + (S.live.alerts.length + 1) + ':' + pid; const a = Object.assign({ id, plan: pid, t: tOf(pid), sev, src: who.level === 'unit' ? 'BD team report' : who.level === 'convoy' ? 'Convoy report' : who.level === 'picket' ? 'Picket report' : 'Brigade report', level: who.level, unit: who.level === 'unit' ? who.id : null, cat, title: cat, body: (where.label ? where.label + ': ' : '') + (note || cat), by: who.name, live: true }, where); S.live.alerts.push(a); showToast('✓ Sent at ' + hhmm(a.t) + '. ' + (who.level === 'brigade' ? 'Movement Control can see it.' : 'The brigade and Movement Control can see it.')); liveEvent(pid, who.name, (who.level === 'brigade' ? 'To Movement Control: ' : sev === 'red' ? 'Problem reported: ' : '') + (sev === 'red' || who.level === 'brigade' ? cat + ' — ' : '') + a.body, { kind: 'report', sev, alert: id, ent: where.ent, level: who.level }); if (who.level === 'brigade') { S.acks[id] = { plan: pid, bde: { t: tOf(pid) } }; } return a; }
function liveProgress(pid, uid, s, by) { const key = pid + ':' + uid; (S.live.progress[key] = S.live.progress[key] || []).push({ t: tOf(pid), s }); liveEvent(pid, by, by + ': cleared up to km ' + km(s) + ' (entered by the unit)', { ent: uid, kind: 'progress' }); }
function liveClose(aid, text, by, pid) { S.live.closes[aid] = { plan: pid, t: tOf(pid), text: (text || 'Problem solved') + (by ? ' — closed by ' + by : '') }; }

/* ---------- overlay drawing ---------- */
const COL = { route: '#1a73e8', routeDone: '#8ab4f8', casing: '#ffffff', red: '#d93025', amber: '#e37400', green: '#188038', grey: '#80868b', navy: '#1d3f6e', blue: '#1a73e8', teal: '#0f9d9a', brown: '#a0522d', purple: '#7b3fbf' };
const UCOL = ['#7e57c2', '#e8710a', '#12b5cb', '#c2185b', '#689f38', '#5c6bc0', '#8d6e63', '#00897b'];
const PCOL = { grey: '#80868b', blue: '#1a73e8', green: '#188038', amber: '#e37400', red: '#d93025', navy: '#5b4fa0' };
function subPath(P, a, b) { const out = []; const pa = SIM.atS(P.route, P.S, a); out.push([pa.x, pa.y]); for (let i = 0; i < P.route.length; i++) if (P.S[i] > a && P.S[i] < b) out.push(P.route[i]); const pb = SIM.atS(P.route, P.S, b); out.push([pb.x, pb.y]); return out; }
function strokePath(V, pts, width, color, dash, alpha, cap) {
  const g = V.g; g.save(); g.globalAlpha = alpha == null ? 1 : alpha; g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = cap || 'round'; g.setLineDash(dash || []);
  g.beginPath(); let pen = false; const step = V.mode === '3d' ? 1 : Math.max(1, Math.floor(pts.length / 1500));
  for (let i = 0; i < pts.length; i += step) { const p = V.toScreen(pts[i][0], pts[i][1], 4); if (!p) { pen = false; continue; } if (!pen) { g.moveTo(p[0], p[1]); pen = true; } else g.lineTo(p[0], p[1]); }
  const l = pts[pts.length - 1]; const p = V.toScreen(l[0], l[1], 4); if (p && pen) g.lineTo(p[0], p[1]);
  g.stroke(); g.restore();
}
function routeRuns(P) { if (P._runs) return P._runs; const runs = []; let cur = null; for (let i = 1; i < P.route.length; i++) { const off = P.route[i][2] === 'offroad'; if (!cur || cur.off !== off) { cur = { off, i0: i - 1, i1: i }; runs.push(cur); } else cur.i1 = i; } P._runs = runs; return runs; }
function drawRoute(V, P, sDone, opt) {
  opt = opt || {}; const w = opt.thin ? 3 : 5;
  const runs = routeRuns(P);
  for (const r of runs) strokePath(V, P.route.slice(r.i0, r.i1 + 1), w + 4, COL.casing, null, 0.95);
  for (const r of runs) { const pts = P.route.slice(r.i0, r.i1 + 1); strokePath(V, pts, w, COL.route, r.off ? [8, 7] : null, 1, r.off ? 'butt' : 'round'); }
  if (sDone > 1) { const pts = subPath(P, 0, sDone); strokePath(V, pts, w, COL.routeDone, null, 1); }
}
function pin(V, x, y, letter, color) { const p = V.toScreen(x, y, 4); if (!p) return; const g = V.g; g.save(); g.translate(p[0], p[1]); g.fillStyle = color; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-4, -8, -11, -13, -11, -21); g.arc(0, -21, 11, Math.PI, 0); g.bezierCurveTo(11, -13, 4, -8, 0, 0); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = '700 12px system-ui,Arial'; g.textAlign = 'center'; g.fillText(letter, 0, -17); g.restore(); return p; }
function tag(V, p, text, bg, fg, border) { const g = V.g; g.font = '700 11px system-ui,Arial'; const w = g.measureText(text).width + 10; g.fillStyle = bg; g.strokeStyle = border || 'rgba(0,0,0,.25)'; g.lineWidth = 1; MAPENG.roundRect(g, p[0] - w / 2, p[1] - 9, w, 18, 5); g.fill(); g.stroke(); g.fillStyle = fg; g.textAlign = 'center'; g.fillText(text, p[0], p[1] + 4); g.textAlign = 'left'; return w; }
function band(V, P, a, b, color, alpha, width) { strokePath(V, subPath(P, a, b), width || 22, color, null, alpha, 'butt'); }

function drawPlan(V, P, now, o) {
  o = o || {}; const T = TLof(P.id); const g = V.g; const pulse = (Math.sin(performance.now() / 130) + 1) / 2; const small = o.thumb;
  const c = T ? cstate(P, now) : null;
  // unit areas: cleared part solid, the rest faint
  if (!small && T) P.units.forEach((u, i) => { const col = UCOL[i % UCOL.length]; const mine = !o.unit || o.unit === u.id; const cu = clearedUpTo(P, u, now); band(V, P, u.a, u.b, mine ? col : '#9aa0a6', mine ? 0.16 : 0.12, o.unit === u.id ? 30 : 22); if (cu > u.a + 5) band(V, P, u.a, cu, mine ? col : '#9aa0a6', mine ? 0.5 : 0.25, o.unit === u.id ? 30 : 22); });
  if (o.selPk) { const pk = P.pickets.find(p => p.id === o.selPk); if (pk) band(V, P, pk.watchA, pk.watchB, '#f9ab00', 0.55, 26); }
  drawRoute(V, P, c && c.departed ? c.sT : 0, { thin: small });
  // start / end
  pin(V, P.route[0][0], P.route[0][1], 'A', '#0b8043'); pin(V, P.route[P.route.length - 1][0], P.route[P.route.length - 1][1], 'B', '#d93025');
  if (!small) { const pa = V.toScreen(P.route[0][0], P.route[0][1], 4); if (pa) V.hit(pa[0], pa[1] - 20, 14, '<b>Start point (A)</b><br>' + esc(P.from)); const pb = V.toScreen(P.route[P.route.length - 1][0], P.route[P.route.length - 1][1], 4); if (pb) V.hit(pb[0], pb[1] - 20, 14, '<b>Release point (B)</b><br>' + esc(P.to)); }
  // checkpoints
  for (const cp of P.checkpoints) { const p = V.toScreen(cp.x, cp.y, 4); if (!p) continue; if (small) { g.fillStyle = '#fff'; g.strokeStyle = COL.navy; g.lineWidth = 2; g.fillRect(p[0] - 4, p[1] - 4, 8, 8); g.strokeRect(p[0] - 4, p[1] - 4, 8, 8); continue; } tag(V, p, cp.id, '#ffffff', COL.navy, COL.navy); V.hit(p[0], p[1], 14, '<b>' + cp.id + ' — ' + esc(cp.name) + '</b><br>km ' + km(cp.s) + ' · planned halt ' + cp.halt + ' min'); }
  if (!T) return;
  // pickets, team vehicles
  if (!small) for (const pk of P.pickets) {
    const st = picketStatus(P, pk, now); const ppl = T.tracks[pk.id + ':people']; const pp = ppl ? ppl.at(now) : { x: pk.x, y: pk.y }; const picked = pk._tPick != null && now >= pk._tPick && st.k >= 4; const p = picked ? null : V.toScreen(pp.x, pp.y, 6), d = V.toScreen(pk.dropX, pk.dropY, 3);
    if (p && d && st.k >= 2) { g.save(); g.strokeStyle = 'rgba(60,64,67,.55)'; g.setLineDash([3, 3]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(d[0], d[1]); g.stroke(); g.restore(); }
    drawPicketMark(V, P, pk, st, p, now, o.selPk === pk.id);
    const k = st.k; if (k >= 1 && k <= 5) { const tr = T.tracks[pk.id]; const q = tr.gps(now); const bb = SIM.baseByName(P.brigade.base); const at = Math.hypot(q.x - bb.x, q.y - bb.y) < 120; if (!at) { const v = V.toScreen(q.x, q.y, 3); if (v) { MILV.draw(g, v[0], v[1], MILV.screenAng(V, q), 'S/D Cabin (team)', { len: MILV.lenFor(V, q.x, q.y, false) * 0.85, ring: COL.teal }); V.hit(v[0], v[1], 10, '<b>' + pk.name + ' vehicle</b> (' + tr.reg + ')<br>' + (k >= 4 ? (picked ? 'Bringing ' + pk.name + ' back to the brigade' : 'Going out to collect ' + pk.name) : k <= 1 ? 'With its BD team' : 'Dropped the picket, going back') + '<br>GPS ' + hhmm(q.fix) + (q.v > 1 ? ' · ' + Math.round(q.v) + ' km/h' : ' · stopped'), { type: 'picket', id: pk.id, plan: P.id }); } } }
  }
  // unit vehicles (GPS)
  if (!small) P.units.forEach((u, i) => { const k = stepOf(P.id, u.id, now); const tr = T.tracks[u.id]; if (k < 1 || (k >= 6 && now > tr.end() + 1)) return; const q = tr.gps(now); const v = V.toScreen(q.x, q.y, 3); if (!v) return; drawTeamMark(V, P, u, i, q, v, k, false); V.hit(v[0], v[1], 12, '<b>' + esc(u.name) + '</b> (' + esc(P.brigade.name) + ', ' + u.strength + ' persons)<br>' + U_STEPS[k] + '<br>Cleared up to km ' + km(clearedUpTo(P, u, now)) + ' of its area km ' + km(u.a) + '–' + km(u.b) + '<br>Vehicle ' + u.reg + ' · GPS ' + hhmm(q.fix) + (q.v > 1 ? ' · ' + Math.round(q.v) + ' km/h' : ''), { type: 'unit', id: u.id, plan: P.id }); });
  // convoy vehicles
  if (c.departed) {
    const n = P.vehicles.length; let leadP = null;
    for (let i = n - 1; i >= 0; i--) { const tr = T.tracks[P.id + ':V' + (i + 1)]; const q = tr.gps(now); const v = V.toScreen(q.x, q.y, 3); if (!v) continue; if (i === 0) leadP = v;
      if (small) { MILV.draw(g, v[0], v[1], MILV.screenAng(V, q), P.vehicles[i].type, { len: thumbLen(V, q), ring: i === 0 || i === n - 1 ? '#e2c46f' : null, stale: q.stale }); continue; }
      const det = TLof(P.id).sOf(0, q.fix) - TLof(P.id).sOf(i, q.fix) > (i + 2) * TLof(P.id).gap; const isCmd = i === 0 || i === n - 1;
      let ang = q.h; if (V.mode === '3d') { const v2 = V.toScreen(q.x + Math.cos(q.h) * 30, q.y + Math.sin(q.h) * 30, 3); if (v2) ang = Math.atan2(-(v2[1] - v[1]), v2[0] - v[0]); }
      MILV.draw(g, v[0], v[1], ang, P.vehicles[i].type, { len: MILV.lenFor(V, q.x, q.y, isCmd), role: i === 0 ? 1 : i === n - 1 ? 2 : 0, det, stale: q.stale, jam: P.vehicles[i].jammer });
      V.hit(v[0], v[1], 11, '<b>Vehicle ' + (i + 1) + (i === 0 ? ' — 1st commander' : i === n - 1 ? ' — 2nd commander' : '') + '</b><br>' + P.vehicles[i].type + ' · ' + P.vehicles[i].reg + '<br>' + (TLof(P.id).veh ? Math.round(teleOf(P, i, q.fix).spd) + ' km/h · fuel ' + Math.round(teleOf(P, i, q.fix).fuel) + '% (est.)<br>' : '') + 'Driver ' + esc(P.vehicles[i].driver || '') + '<br>km ' + km(TLof(P.id).sOf(i, q.fix)) + (q.stale ? '<br><b>No new position since ' + hhmm(q.fix) + '</b>' : ' · GPS ' + hhmm(q.fix)) + (det ? '<br>Separated from the column' : ''), { type: 'vehicle', plan: P.id, n: i + 1 });
      if ((V.zoom > 5.2 || V.mode === '3d') && isCmd) { g.font = '700 10px system-ui'; g.lineWidth = 3; g.strokeStyle = '#fff'; const lb = i === 0 ? '1st' : '2nd'; g.strokeText(lb, v[0] + 10, v[1] - 8); g.fillStyle = COL.navy; g.fillText(lb, v[0] + 10, v[1] - 8); }
    }
    if (leadP && !small && !c.arrived) { tag(V, [leadP[0], leadP[1] - 22], P.name + (c.stale ? ' · last fix ' + hhmm(c.fix) : ''), c.stale ? '#80868b' : COL.blue, '#fff', 'rgba(0,0,0,.2)'); }
  }
  // alert pins
  for (const a of openAlerts(P.id, now)) { if (a.x == null || a.sev === 'grey') continue; const p = V.toScreen(a.x, a.y, 6); if (!p) continue; const un = needsAck(a, o.level || 'sec'); const col = a.sev === 'red' ? COL.red : COL.amber; const r = small ? 7 : 11;
    if (un) { g.save(); g.globalAlpha = 1 - pulse; g.fillStyle = col; g.beginPath(); g.arc(p[0], p[1] - (small ? 9 : 16), r + 16 * pulse, 0, 7); g.fill(); g.restore(); }
    g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(p[0], p[1] - (small ? 9 : 16), r, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = '800 ' + (small ? 10 : 14) + 'px system-ui'; g.textAlign = 'center'; g.fillText('!', p[0], p[1] - (small ? 5 : 11)); g.textAlign = 'left';
    if (!small) V.hit(p[0], p[1] - 16, 14, '<b style="color:' + col + '">' + esc(a.title) + '</b><br>' + hhmm(a.t) + ' · ' + esc(a.src) + (ackOf(a, o.level || 'sec') ? '<br>Acknowledged ' + hhmm(ackOf(a, o.level || 'sec').t) : '<br><b>Not yet acknowledged</b>'), { type: 'alert', id: a.id, plan: P.id }); }
}

/* ---------- linear strip (route at a glance) ---------- */
function stripHTML(P, now) {
  const c = cstate(P, now); const L = P.L; const pc = s => clamp(s / L * 100, 0, 100);
  let h = '<div class="strip"><div class="ln"></div>' + (c.departed ? '<div class="done" style="width:' + pc(c.sT) + '%"></div>' : '');
  h += '<div class="mk end" style="left:0%"><i></i><span>A</span></div><div class="mk end" style="left:100%"><i></i><span>B</span></div>';
  for (const cp of P.checkpoints) h += '<div class="mk" style="left:' + pc(cp.s) + '%"><i></i><span>' + cp.id + '</span></div>';
  for (const pk of P.pickets) { const st = picketStatus(P, pk, now); h += '<div class="pk" title="' + pk.name + '" style="left:' + pc(pk.s) + '%;border-bottom-color:' + PCOL[st.col] + '"></div>'; }
  if (c.departed) h += '<div class="cv' + (c.stale ? ' stale' : '') + '" style="left:' + pc(c.sL) + '%;width:calc(' + Math.max(0, pc(c.sL) - pc(c.sT)) + '% + 14px)"></div>';
  for (const a of openAlerts(P.id, now)) if (a.s != null && a.sev === 'red') h += '<div class="al" style="left:' + pc(a.s) + '%">!</div>';
  return h + '</div>';
}

/* ---------- the brigade owns every status: field reports wait for the brigade, the brigade updates everyone ---------- */
let INBOXSEQ = 1;
// a field screen reports a status change: it goes to the brigade, which confirms it (then every screen changes)
function fieldStep(P, ent, k, text, from) { const t = tOf(P.id); S.live.inbox.push({ id: 'IN' + (INBOXSEQ++), plan: P.id, t, ent, k, kind: 'step', text, from }); liveEvent(P.id, from, text + ' (sent to the brigade)', { ent, kind: 'field', toast: false }); showToast('✓ Sent to the brigade at ' + hhmm(t) + '. The status changes on every screen once the brigade updates it.'); }
function fieldProgress(P, u, s, from) { const t = tOf(P.id); S.live.inbox.push({ id: 'IN' + (INBOXSEQ++), plan: P.id, t, ent: u.id, s, kind: 'progress', text: u.name + ': cleared up to km ' + km(s), from }); liveEvent(P.id, from, u.name + ': cleared up to km ' + km(s) + ' (sent to the brigade)', { ent: u.id, kind: 'field', toast: false }); showToast('✓ Sent to the brigade. It will update the route on every screen.'); }
// items still waiting: drop the ones the brigade has handled or that the status already shows
function pendingInbox(P, now) { return S.live.inbox.filter(x => x.plan === P.id && !x.done && x.t <= now && !(x.kind === 'step' && stepOf(P.id, x.ent, now) >= x.k) && !(x.kind === 'progress' && clearedUpTo(P, P.units.find(u => u.id === x.ent), now) >= x.s)); }
function pendingFor(P, ent, now) { return pendingInbox(P, now).filter(x => x.ent === ent); }
function confirmInbox(P, id) { const x = S.live.inbox.find(i => i.id === id); if (!x) return; x.done = 'confirmed';
  if (x.kind === 'step') { const key = P.id + ':' + x.ent; (S.live.steps[key] = S.live.steps[key] || []).push({ t: tOf(P.id), k: x.k }); liveEvent(P.id, P.brigade.name, x.text, { ent: x.ent, kind: 'update', via: x.from, toast: false }); }
  else { const key = P.id + ':' + x.ent; (S.live.progress[key] = S.live.progress[key] || []).push({ t: tOf(P.id), s: x.s }); liveEvent(P.id, P.brigade.name, x.text, { ent: x.ent, kind: 'progress', via: x.from, toast: false }); }
  showToast('✓ Updated. Every screen now shows: ' + esc(x.text)); }
function dismissInbox(P, id) { const x = S.live.inbox.find(i => i.id === id); if (x) { x.done = 'noted'; liveEvent(P.id, P.brigade.name, 'Noted, status not changed: ' + x.text, { ent: x.ent, kind: 'note', via: x.from, toast: false }); } }
// the brigade sets a status itself (for example after a phone call)
function brigadeStep(P, ent, k, text, via) { const key = P.id + ':' + ent; (S.live.steps[key] = S.live.steps[key] || []).push({ t: tOf(P.id), k }); liveEvent(P.id, P.brigade.name, text, { ent, kind: 'update', via, toast: false }); showToast('✓ Updated. Every screen now shows: ' + esc(text)); }

/* route condition per BD team area: from the brigade's updates (its own, or confirmed from the team) */
const ROUTE_CONDS = { 'Not cleared yet': 'grey', 'Being cleared': 'blue', 'Cleared': 'green', 'Slow going': 'amber', 'Blocked': 'red', 'Problem reported': 'red' };
function routeCond(P, u, now) {
  const k = stepOf(P.id, u.id, now); const st = stepTimes(P.id, u.id, now); const cu = clearedUpTo(P, u, now);
  let auto = k >= 3 ? { cond: 'Cleared', note: 'whole area, km ' + km(u.a) + '–' + km(u.b), t: st[3] } : k === 2 ? { cond: 'Being cleared', note: 'cleared up to km ' + km(cu), t: st[2] } : { cond: 'Not cleared yet', note: '', t: null };
  const lu = eventsOf(P.id, now).filter(e => e.ent === u.id && e.by === P.brigade.name).pop(); if (lu && auto.t != null) { auto.t = Math.max(auto.t, lu.t); auto.via = lu.via; }
  const al = openAlerts(P.id, now).find(a => a.sev === 'red' && ((a.unit === u.id) || (a.s != null && a.s >= u.a && a.s <= u.b)));
  if (al) auto = { cond: 'Problem reported', note: al.title, t: al.t, via: al.by };
  const man = (S.live.route[P.id + ':' + u.id] || []).filter(r => r.t <= now).pop();
  const r = man && (auto.t == null || man.t >= auto.t) ? man : auto;
  return Object.assign({ col: ROUTE_CONDS[r.cond] || 'grey', by: P.brigade.name }, r);
}
function setRouteCond(P, u, cond, note) { const key = P.id + ':' + u.id; const t = tOf(P.id); (S.live.route[key] = S.live.route[key] || []).push({ t, cond, note }); liveEvent(P.id, P.brigade.name, 'Route ' + u.name + ' area (km ' + km(u.a) + '–' + km(u.b) + '): ' + cond + (note ? ' — ' + note : ''), { ent: u.id, kind: 'route', toast: false }); showToast('✓ Route condition updated on every screen: ' + esc(u.name + ' area ' + cond)); }
function routeTableHTML(P, now, editable) {
  let h = '<table class="t rtab"><tr><th>Area</th><th>Condition</th><th>Updated by the brigade</th></tr>';
  P.units.forEach((u, i) => { const r = routeCond(P, u, now);
    h += '<tr><td class="small"><b style="color:' + UCOL[i % UCOL.length] + '">■</b> ' + esc(u.name) + '<div class="tiny muted">km ' + km(u.a) + '–' + km(u.b) + '</div></td><td><span class="pill ' + r.col + '">' + esc(r.cond) + '</span>' + (r.note ? '<div class="tiny">' + esc(r.note) + '</div>' : '') + '</td><td class="tiny">' + (r.t != null ? hhmm(r.t) + ' · ' + esc(P.brigade.name) + (r.via ? '<div class="muted">from ' + esc(r.via) + '</div>' : '') : '<span class="muted">—</span>') + '</td></tr>';
    if (editable) h += '<tr class="rset"><td colspan="3"><div class="rrow"><select data-rcond="' + u.id + '">' + Object.keys(ROUTE_CONDS).filter(c => c !== 'Problem reported').map(c => '<option ' + (c === r.cond ? 'selected' : '') + '>' + c + '</option>').join('') + '</select><input type="text" data-rnote="' + u.id + '" placeholder="Note (optional)"><button class="tbtn" data-rset="' + u.id + '">Update</button></div></td></tr>'; });
  return h + '</table>';
}
function inboxHTML(P, now) { const list = pendingInbox(P, now); if (!list.length) return '';
  return '<div class="inbox"><div class="ihead"><b>From the field — ' + list.length + ' waiting for you</b><span class="small">Nothing changes on other screens until you update it.</span></div>' + list.map(x => '<div class="iitem"><div><span class="num faint">' + hhmm(x.t) + '</span> <b>' + esc(x.from) + '</b><div class="small">' + esc(x.text) + '</div></div><div class="ibtns"><button class="tbtn primary" data-iok="' + x.id + '">Update status</button><button class="tbtn" data-ino="' + x.id + '">Just note it</button></div></div>').join('') + '</div>'; }
/* ---------- icons ---------- */
const IC = {
  play: '<svg viewBox="0 0 16 16"><path d="M4 2l10 6-10 6z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 16 16"><path d="M3 2h4v12H3zM9 2h4v12H9z" fill="currentColor"/></svg>',
  stop: '<svg viewBox="0 0 16 16"><path d="M3 3h10v10H3z" fill="currentColor"/></svg>',
  back: '<svg viewBox="0 0 16 16" width="14" height="14"><path d="M10 3L5 8l5 5" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
  people: '<svg viewBox="0 0 36 36"><circle cx="12" cy="11" r="5" fill="currentColor"/><circle cx="25" cy="12" r="4" fill="currentColor"/><path d="M3 30c0-6 4-10 9-10s9 4 9 10z" fill="currentColor"/><path d="M19 30c0-5 2-9 6-9s8 3 8 9z" fill="currentColor" opacity=".7"/></svg>',
  box: '<svg viewBox="0 0 36 36"><path d="M6 12l12-6 12 6v13l-12 6-12-6z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M6 12l12 6 12-6M18 18v13" stroke="currentColor" stroke-width="3" fill="none"/></svg>',
  block: '<svg viewBox="0 0 36 36"><rect x="4" y="12" width="28" height="9" rx="2" fill="currentColor"/><path d="M9 21v9M27 21v9" stroke="currentColor" stroke-width="3"/><path d="M8 12l6 9M17 12l6 9M26 12l5 8" stroke="#fff" stroke-width="2.5"/></svg>',
  burst: '<svg viewBox="0 0 36 36"><path d="M18 3l3 9 9-4-5 8 8 4-9 2 3 9-8-6-6 8-1-10-9 1 7-6-6-7 9 1z" fill="currentColor"/></svg>',
  truck: '<svg viewBox="0 0 36 36"><path d="M3 10h18v14H3zM21 15h7l5 5v4H21z" fill="currentColor"/><circle cx="9" cy="27" r="3.5" fill="#fff" stroke="currentColor" stroke-width="2.5"/><circle cx="27" cy="27" r="3.5" fill="#fff" stroke="currentColor" stroke-width="2.5"/></svg>',
  phone: '<svg viewBox="0 0 36 36"><rect x="11" y="4" width="14" height="28" rx="3" fill="none" stroke="currentColor" stroke-width="3"/><path d="M6 6l24 24" stroke="currentColor" stroke-width="3.5"/></svg>',
  hurt: '<svg viewBox="0 0 36 36"><rect x="13" y="4" width="10" height="28" rx="2" fill="currentColor"/><rect x="4" y="13" width="28" height="10" rx="2" fill="currentColor"/></svg>',
  pen: '<svg viewBox="0 0 36 36"><path d="M7 29l3-9 15-15 6 6-15 15z" fill="currentColor"/><path d="M5 31h26" stroke="currentColor" stroke-width="2.5"/></svg>',
  tri: c => '<svg viewBox="0 0 20 20" width="20" height="20"><path d="M10 2l8 15H2z" fill="' + c + '" stroke="#fff" stroke-width="1.5"/></svg>',
  sq: c => '<svg viewBox="0 0 20 20" width="20" height="20"><rect x="3" y="3" width="14" height="14" fill="' + c + '" stroke="#fff" stroke-width="1.5"/></svg>',
  chev: c => '<svg viewBox="0 0 20 20" width="20" height="20"><path d="M17 10L3 17l3-7-3-7z" fill="' + c + '" stroke="#fff" stroke-width="1.2"/></svg>',
  hex: '<svg viewBox="0 0 20 20" width="20" height="20"><path d="M10 1l8 4.5v9L10 19l-8-4.5v-9z" fill="#1d3f6e"/></svg>',
  dotc: c => '<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="6" fill="' + c + '" stroke="#fff" stroke-width="2"/></svg>'
};
const PROBLEMS = [['Suspicious people', 'people'], ['Suspicious object', 'box'], ['Road blocked', 'block'], ['Firing / attack', 'burst'], ['Vehicle broken down', 'truck'], ['Picket not answering', 'phone'], ['Someone hurt', 'hurt'], ['Something else', 'pen']];
const evText = e => (e.by && e.text.startsWith(e.by) ? e.text.slice(e.by.length).replace(/^[:\s]+/, '') : e.text);
function legendHTML(extra) { return '<div class="r">' + IC.chev('#1d3f6e') + 'Convoy (1st and 2nd commander dark)</div><div class="r">' + IC.sq('#7e57c2') + 'BD team vehicle (GPS)</div><div class="r"><span style="display:inline-block;width:20px;height:10px;background:#7e57c2;opacity:.55"></span>BD team area: dark = cleared</div><div class="r">' + UI.person('#188038') + 'Picket: one soldier at the post</div><div class="r">' + UI.person('#6f7a72', true) + 'Planned post, soldier not dropped off yet</div><div class="r">' + IC.dotc('#0f9d9a') + 'Picket team vehicle (GPS)</div><div class="r">' + IC.dotc('#d93025') + 'Reported problem</div><div class="r"><span style="display:inline-block;width:20px;height:6px;background:#1a73e8;border-radius:3px"></span>Route (dashed = off-road)</div>' + (extra || ''); }
function bbox(pts) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } return [x0, y0, x1, y1]; }
const LVLNAME = { sec: 'Movement Control', bde: 'Brigade' };

/* ---------- HOME (Movement Control) ---------- */
const HOME = { built: false, views: {} };
function buildHome() {
  const root = $('#home'); root.innerHTML = '<div class="wrap"><div class="home-head"><div><h1>Convoys</h1><div class="muted" id="homeSum"></div></div></div><div class="cards" id="cards"></div></div>';
  let cards = $('#cards', root); const dates = [...new Set(S.plans.map(P => P.date || 'Planned'))]; const groups = {};
  root.querySelector('.wrap').removeChild(cards); dates.forEach((d, i) => { const h = document.createElement('h2'); h.className = 'dayhead'; h.textContent = d; root.querySelector('.wrap').appendChild(h); const g = document.createElement('div'); g.className = 'cards'; root.querySelector('.wrap').appendChild(g); groups[d] = g; }); cards = groups[dates[0]];
  const nc = document.createElement('div'); nc.className = 'newcard'; nc.innerHTML = '<div class="plus">+</div><b>Plan a new convoy</b><span class="muted small">Choose the brigade, draw the route, set BD team areas and pickets</span>'; nc.onclick = () => go('#/plan'); cards.appendChild(nc);
  for (const v of Object.values(HOME.views)) v.destroy(); HOME.views = {};
  for (const P of S.plans) {
    const el = document.createElement('div'); el.className = 'ccard'; el.dataset.id = P.id; el.tabIndex = 0;
    el.innerHTML = '<div class="thumb"></div><div class="body"><div class="row1"><div><div class="title">' + esc(P.name) + '</div><div class="ctitle">' + esc(P.title || '') + '</div></div><span class="st"></span></div><div class="desc">' + esc(P.blurb || '') + '</div><div class="cclock"><button class="cplay" aria-label="Play or pause this convoy"></button><b class="num ct"></b><span class="faint small">this convoy\'s clock</span></div><div class="route">' + esc(P.from) + ' → ' + esc(P.to) + ' · ' + km(P.L) + ' km · departs ' + hhmm(P.dep) + '</div><div class="calerts"></div><div class="stripbox"></div><div class="foot"><span class="pr"></span><span class="nx num"></span></div></div>';
    $('.cplay', el).onclick = e => { e.stopPropagation(); const k = clk(P.id); k.playing = !k.playing; render(true); };
    el.onclick = () => go('#/convoy/' + P.id); el.onkeydown = e => { if (e.key === 'Enter') go('#/convoy/' + P.id); };
    (groups[P.date || 'Planned'] || cards).appendChild(el);
    const mv = new MAPENG.MapView($('.thumb', el), { interactive: false, controls: false, style: 'map' }); HOME.views[P.id] = mv;
    const [x0, y0, x1, y1] = bbox(P.route); requestAnimationFrame(() => mv.fitBox(x0, y0, x1, y1, 22));
    mv.hooks.over = V => drawPlan(V, P, tOf(P.id), { thumb: true });
  }
  HOME.built = true; HOME.count = S.plans.length;
}
function renderHome() {
  if (!HOME.built || HOME.count !== S.plans.length) buildHome();
  let moving = 0, attn = 0, done = 0;
  for (const P of S.plans) {
    const el = $('.ccard[data-id="' + P.id + '"]'); if (!el) continue; const now = tOf(P.id); const st = planStatus(P, now, 'sec');
    if (st.departed && !st.arrived) moving++; if (st.red) attn++; if (st.arrived && !st.cancelled) done++;
    el.classList.toggle('alarm', st.red > 0); el.classList.toggle('attn', st.openRed > 0 && !st.red);
    $('.st', el).innerHTML = (st.red ? '<span class="pill solidred">' + st.red + ' to acknowledge</span> ' : '') + '<span class="pill ' + st.col + '">' + esc(st.status) + '</span>';
    const k = clk(P.id); $('.ct', el).textContent = hhmm(k.t); $('.cplay', el).innerHTML = k.playing ? IC.pause : IC.play; $('.cplay', el).classList.toggle('on', k.playing);
    const un = unackedRed(P.id, now, 'sec'); const ca = $('.calerts', el); const sig = un.map(a => a.id).join('|');
    if (ca.dataset.sig !== sig) { ca.dataset.sig = sig; ca.innerHTML = un.map(a => '<div class="calert"><div><b>' + esc(a.title) + '</b><span>' + hhmm(a.t) + ' · ' + (isReportLevel(a) ? 'from ' + esc(a.by) : esc(a.src)) + '</span></div><button data-cack="' + esc(a.id) + '">Acknowledge</button></div>').join(''); $$('[data-cack]', ca).forEach(b => b.onclick = e => { e.stopPropagation(); ack(b.dataset.cack, P.id, 'sec'); }); }
    $('.stripbox', el).innerHTML = stripHTML(P, now);
    $('.pr', el).textContent = P.brigade.name + ' · ' + P.units.length + ' BD teams';
    $('.nx', el).textContent = st.cancelled ? (st.backed ? 'Cancelled · back ' + hhmm(st.cancelled.back) : 'Cancelled · back ~' + (st.cancelled.back ? hhmm(st.cancelled.back) : '?')) : st.arrived ? 'Arrived ' + hhmm(TLof(P.id).arrived) : st.departed ? (st.stale ? 'Last position ' + hhmm(st.fix) : 'Next: ' + st.nextCP.id + (st.eta ? ' ~' + hhmm(st.eta) : '')) : 'Departs ' + hhmm(TLof(P.id).dep);
  }
  $('#homeSum').textContent = S.plans.length + ' planned · ' + moving + ' on the road · ' + done + ' arrived' + (attn ? ' · ' + attn + ' need' + (attn > 1 ? '' : 's') + ' attention' : '');
}

/* ---------- CONVOY PAGE (Movement Control) and BRIGADE DASHBOARD share this view ---------- */
const CV = { view: null, id: null, level: 'sec' };
function buildConvoy(id, level) {
  const P = plan(id); if (!P) return go('#/');
  if (CV.view) CV.view.destroy(); CV.level = level; CV.exp = {};
  const bde = level === 'bde';
  const head = bde
    ? '<button class="back" id="cvBack">' + IC.back + ' ' + esc(P.brigade.name) + ' overview</button><div class="titlerow"><div><div class="eyebrow">' + esc(P.brigade.name) + ' · Convoy control</div><h1 data-live="name">' + esc(P.name) + '</h1><div class="ctitle"><span data-live="title">' + esc(P.title || '') + '</span> · ' + esc(P.date || 'today') + '</div><div class="muted small">' + esc(P.code) + ' · ' + esc(P.from) + ' → ' + esc(P.to) + ' · ' + km(P.L) + ' km · ' + esc(P.cargo) + '</div></div><span id="cvStatus"></span></div><div class="bigbtns" style="margin-top:10px"><button class="tbtn primary" id="bdeSend">Send update to Movement Control</button><button class="tbtn" id="bdeMsg">Message the convoy</button></div><div id="relBox"></div>'
    : '<button class="back" id="cvBack">' + IC.back + ' All convoys</button><div class="titlerow"><div><h1 data-live="name">' + esc(P.name) + '</h1><div class="ctitle"><span data-live="title">' + esc(P.title || '') + '</span>' + (P.date ? ' · ' + esc(P.date) : '') + '</div><div class="muted small">' + esc(P.code) + ' · ' + esc(P.brigade.name) + ' · ' + esc(P.from) + ' → ' + esc(P.to) + ' · ' + km(P.L) + ' km · ' + esc(P.cargo) + '</div></div><span id="cvStatus"></span></div>' + '<div class="desc" style="margin-top:6px" data-live="blurb">' + esc(P.blurb || '') + '</div>';
  const tabs = bde ? [['units', 'Route & teams'], ['pickets', 'Pickets'], ['now', 'Convoy'], ['vehicles', 'Vehicles'], ['people', 'People'], ['edit', 'Update'], ['log', 'Log']] : [['now', 'Now'], ['units', 'Route & teams'], ['pickets', 'Pickets'], ['vehicles', 'Vehicles'], ['people', 'People'], ['log', 'Log']];
  S.tab = tabs[0][0];
  const root = $(bde ? '#brigade' : '#convoy'); root.innerHTML = '<div class="cpage"><div class="mapcol"><div class="mv"></div><div class="legend">' + legendHTML() + '</div><button class="mapbtn" id="followBtn">Follow convoy</button></div><aside class="side"><div class="head">' + head + '</div><div class="alerts" id="cvAlerts"></div><nav class="tabs" id="cvTabs">' + tabs.map(([k, l]) => '<button data-t="' + k + '">' + l + '</button>').join('') + '</nav><div class="tabpane" id="cvPane"></div></aside></div>';
  $('#cvBack').onclick = () => go(bde ? '#/bde/' + P.brigade.id : '#/'); if (bde) { $('#bdeSend').onclick = () => openBrigadeUpdate(P); $('#bdeMsg').onclick = () => openConvoyMessage(P); }
  $$('#cvTabs button').forEach(b => b.onclick = () => { S.tab = b.dataset.t; renderConvoy(true); });
  const mv = new MAPENG.MapView($('.mv', root), { coord: true }); CV.view = mv; CV.id = id; mv.alwaysOver = true;
  const [x0, y0, x1, y1] = bbox(P.route.concat(P.pickets.map(k => [k.x, k.y]), [[SIM.baseByName(P.brigade.base).x, SIM.baseByName(P.brigade.base).y]]));
  requestAnimationFrame(() => mv.fitBox(x0, y0, x1, y1, 60));
  mv.hooks.over = V => drawPlan(V, P, tOf(P.id), { selPk: S.openPk, level: CV.level });
  mv.hooks.click = (w, hit) => { if (!hit) return; if (hit.type === 'picket') { S.tab = 'pickets'; S.openPk = hit.id; renderConvoy(true); const li = $('#pk-' + hit.id); if (li) li.scrollIntoView({ block: 'nearest' }); } if (hit.type === 'unit') { S.tab = 'units'; renderConvoy(true); } if (hit.type === 'alert') { const el = $('#al-' + CSS.escape(hit.id)); if (el) el.scrollIntoView({ block: 'nearest' }); } if (hit.type === 'vehicle' && !bde) { S.tab = 'vehicles'; renderConvoy(true); } };
  $('#followBtn').onclick = () => { S.follow = !S.follow; $('#followBtn').classList.toggle('on', S.follow); };
  S.follow = false; CV.lastPane = ''; CV.akey = '';
}
function focusOn(x, y, z) { const v = CV.view; if (!v) return; if (v.mode === '3d') { v.cam.tx = x; v.cam.ty = y; v.cam.dist = Math.min(v.cam.dist, 5000); } else v.setView(x, y, Math.max(v.zoom, z || 5.5)); }
function chainLine(a) { // who has seen what, along the reporting chain
  const parts = []; if (isReportLevel(a) && a.level !== 'brigade') parts.push('From ' + esc(a.by)); else if (a.level === 'brigade') parts.push('From ' + esc(a.by)); else parts.push(esc(a.src));
  if (a.sev === 'red') { if (a.level !== 'brigade') { const b = ackOf(a, 'bde'); parts.push(b ? 'Brigade saw it ' + hhmm(b.t) : 'Brigade has not acknowledged yet'); } const s = ackOf(a, 'sec'); parts.push(s ? 'Movement Control saw it ' + hhmm(s.t) : 'Movement Control has not acknowledged yet'); }
  return parts.join(' · ');
}
function alertCard(a, now, lvl) {
  const closed = isClosed(a, now); const un = needsAck(a, lvl); const cls = a.sev + (un ? ' unack' : a.sev === 'red' ? ' acked' : '');
  if (!un && !(CV.exp && CV.exp[a.id])) return '<div class="acard compact ' + cls + '" id="al-' + esc(a.id) + '" data-exp="' + esc(a.id) + '"><div class="t1"><b>' + esc(a.title) + '</b><span class="meta num">' + hhmm(a.t) + '</span></div><div class="meta">' + (a.sev === 'red' ? 'Open until closed by ' + (isReportLevel(a) && a.level !== 'brigade' ? esc(a.by) + ' or the brigade' : 'the brigade') : a.sev === 'grey' ? 'Status' : 'Watch') + ' · ' + esc(a.src) + ' <span class="more">details ▾</span></div></div>';
  return '<div class="acard ' + cls + '" id="al-' + esc(a.id) + '"><div class="t1"><b>' + esc(a.title) + '</b><span class="meta num">' + hhmm(a.t) + '</span></div><div class="meta">' + chainLine(a) + (closed ? ' · ended ' + hhmm(closed.t) : '') + '</div><p>' + esc(a.body) + '</p>' + (a.drill ? '<div class="drill">' + esc(a.drill) + '</div>' : '') + (closed ? '<p class="small">' + esc(closed.text || '') + '</p>' : '')
    + '<div class="acts">' + (!un ? '<button class="abtn ghost" data-exp="' + esc(a.id) + '">Less ▴</button>' : '') + (un ? '<button class="abtn ack" data-ack="' + esc(a.id) + '">Acknowledge</button>' : '') + (a.x != null ? '<button class="abtn ghost" data-show="' + a.x + ',' + a.y + '">Show on map</button>' : '') + (lvl === 'bde' && !closed && a.sev !== 'grey' && a.level !== 'gps' ? '<button class="abtn ghost" data-close="' + esc(a.id) + '">Close</button>' : '') + '</div></div>';
}
function renderConvoy(force) {
  { const Q = plan(CV.id); if (Q) $$('.cpage [data-live]').forEach(e => { const v = Q[e.dataset.live] || ''; if (e.textContent !== v) e.textContent = v; }); }
  const P = plan(CV.id); if (!P) return; const lvl = CV.level; const now = tOf(P.id); const c = planStatus(P, now, lvl); const T = TLof(P.id);
  $('#cvStatus').innerHTML = '<span class="pill ' + c.col + '">' + esc(c.status) + '</span>';
  if (lvl === 'bde') { const rb = $('#relBox'); const ready = eventsOf(P.id, now).filter(e => /^Ready to leave/.test(e.text) && /commander \(/.test(e.by || '')).pop(); const notBack = P.units.filter(u => stepOf(P.id, u.id, now) < 6).length; const rel = T.events.find(e => e.kind === 'release' && (e.t <= now || S.release[P.id] != null));
    let r = '';
    if (!c.departed && !rel) r = releaseHTML(P, now, ready, notBack); else if (false) r = '<div class="relbox"><div><b>' + esc(P.name) + ' is waiting at ' + esc(P.from) + '</b><div class="small">' + (ready ? '<span style="color:var(--green);font-weight:700">Convoy reported ready at ' + hhmm(ready.t) + '.</span> ' : 'The convoy has not reported ready yet. ') + 'Planned departure ' + hhmm(P.dep) + '.' + (notBack ? ' <span style="color:var(--amber);font-weight:700">' + notBack + ' of ' + P.units.length + ' BD teams are not back yet.</span>' : ' All BD teams are back.') + '</div></div><button class="bb next" id="relBtn">Release the convoy now</button></div>';
    else if (!c.departed && rel) r = '<div class="relbox ok"><b>Released at ' + hhmm(rel.t) + '.</b> The convoy is leaving.</div>';
    r += inboxHTML(P, now);
    if (rb.dataset.h !== r) { rb.dataset.h = r; rb.innerHTML = r; $$('#relBox [data-iok]').forEach(x => x.onclick = () => { confirmInbox(P, x.dataset.iok); render(true); }); $$('#relBox [data-ino]').forEach(x => x.onclick = () => { dismissInbox(P, x.dataset.ino); render(true); }); const b = $('#relBtn'); if (b) b.onclick = () => { if (notBack && !confirm(notBack + ' BD team(s) are not back at the brigade yet. Release the convoy anyway?')) return; releaseConvoy(P.id); }; } }
  const all = alertsOf(P.id, now); const un = all.filter(a => needsAck(a, lvl)); const openAck = all.filter(a => a.sev === 'red' && !needsAck(a, lvl) && !isClosed(a, now)); const watch = all.filter(a => a.sev !== 'red' && !isClosed(a, now));
  const ah = un.map(a => alertCard(a, now, lvl)).join('') + openAck.map(a => alertCard(a, now, lvl)).join('') + (watch.length ? '<div class="sec-title" style="margin-top:4px">Things to watch</div>' + watch.map(a => alertCard(a, now, lvl)).join('') : '');
  if (force || CV.akey !== ah) { $('#cvAlerts').innerHTML = ah; CV.akey = ah;
    $$('#cvAlerts [data-ack]').forEach(b => b.onclick = e => { e.stopPropagation(); ack(b.dataset.ack, CV.id, lvl); });
    $$('#cvAlerts [data-show]').forEach(b => b.onclick = e => { e.stopPropagation(); const [x, y] = b.dataset.show.split(',').map(Number); focusOn(x, y, 6.5); });
    $$('#cvAlerts [data-close]').forEach(b => b.onclick = e => { e.stopPropagation(); liveClose(b.dataset.close, 'Closed', P.brigade.name, P.id); render(true); });
    $$('#cvAlerts [data-exp]').forEach(b => b.onclick = e => { if (e.target.closest('[data-ack],[data-show],[data-close]')) return; e.stopPropagation(); CV.exp[b.dataset.exp] = !CV.exp[b.dataset.exp]; renderConvoy(true); }); }
  $$('#cvTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === S.tab));
  if (S.follow && c.departed && CV.view) { const q = T.tracks[P.id + ':V1'].gps(now); if (CV.view.mode === '3d') { CV.view.cam.tx = q.x; CV.view.cam.ty = q.y; } else { CV.view.cx = q.x; CV.view.cy = q.y; CV.view.dirtyT = true; } }
  let h = '';
  if (S.tab === 'now') h = convoyNowHTML(P, now, c);
  else if (S.tab === 'units') h = unitsHTML(P, now);
  else if (S.tab === 'pickets') h = picketsTabHTML(P, now); else if (false) h = '<p class="small muted" style="margin-top:0">' + (CV.level === 'bde' ? 'Pickets report to you by wireless phone. <b>You update each picket\'s status</b>; every screen shows it. Problem reports reach Movement Control at once.' : 'Pickets report to ' + esc(P.brigade.name) + ' by wireless phone. Every picket status is set by the brigade. Problem reports reach you at once.') + '</p><ul class="list">' + P.pickets.map(pk => picketItem(P, pk, now)).join('') + '</ul>';
  else if (S.tab === 'vehicles') h = vehiclesHTML(P, now, c);
  else if (S.tab === 'people') h = peopleHTML(P, now);
  else if (S.tab === 'edit') h = editHTML(P, now, c);
  else if (S.tab === 'log') h = logHTML(P, now); else if (false) h = '<div class="chips">' + [['all', 'All'], ['alerts', 'Alerts'], ['reports', 'Reports'], ['convoy', 'From the convoy'], ['gps', 'GPS']].map(([k, l]) => '<button data-f="' + k + '" class="' + (S.logFilter === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div><div class="log">' + logItems(P, now).map(e => '<div class="it"><span class="num faint">' + hhmm(e.t) + '</span><div><span class="by">' + esc(e.by) + (e.via && e.via !== e.by ? ' <span class="faint">(from ' + esc(e.via) + ')</span>' : '') + '</span> ' + (e.sev === 'red' ? '<span class="pill red">alert</span> ' : e.sev === 'amber' ? '<span class="pill amber">watch</span> ' : '') + esc(evText(e)) + '</div></div>').join('') + '</div>';
  const pane = $('#cvPane'); const pkey = S.tab + '|' + h; if (S.tab === 'edit' && !force && pane.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (force || pkey !== CV.lastPane) { const sc = pane.closest('.side').scrollTop; pane.innerHTML = h; CV.lastPane = pkey; pane.closest('.side').scrollTop = sc;
    $$('#cvPane [data-show]').forEach(b => b.onclick = e => { e.stopPropagation(); const [x, y] = b.dataset.show.split(',').map(Number); focusOn(x, y, 6); });
    $$('#cvPane .lhead').forEach(b => b.onclick = () => { const id = b.parentNode.dataset.pk; S.openPk = S.openPk === id ? null : id; renderConvoy(true); });
    $$('#cvPane .chips button').forEach(b => b.onclick = () => { S.logFilter = b.dataset.f; renderConvoy(true); });
    $$('#cvPane [data-veh]').forEach(b => b.onclick = () => { S.openVeh = S.openVeh === +b.dataset.veh ? null : +b.dataset.veh; renderConvoy(true); });
    $$('#cvPane [data-team]').forEach(b => b.onclick = () => { S.openTeam = S.openTeam === b.dataset.team ? null : b.dataset.team; renderConvoy(true); });
    $$('#cvPane [data-pkset]').forEach(b => b.onclick = e => { e.stopPropagation(); const pk = P.pickets.find(x => x.id === b.dataset.pkset); const k = +b.dataset.k; brigadeStep(P, pk.id, k, pk.name + ': ' + PK_STEPS[k], 'phone call'); render(true); });
    $$('#cvPane [data-pkquiet]').forEach(b => b.onclick = e => { e.stopPropagation(); const pk = P.pickets.find(x => x.id === b.dataset.pkquiet); liveEvent(P.id, P.brigade.name, pk.name + ' checked in: all quiet', { ent: pk.id, kind: 'routine', via: pk.name, toast: false }); showToast('✓ ' + pk.name + ' check-in recorded. Every screen shows it.'); render(true); });
    $$('#cvPane [data-pksilent]').forEach(b => b.onclick = e => { e.stopPropagation(); const pk = P.pickets.find(x => x.id === b.dataset.pksilent); liveProblem(P.id, { name: P.brigade.name, id: P.brigade.id, level: 'brigade' }, 'Picket not answering', pk.name + ' is not answering the wireless phone. The brigade is checking.', { label: pk.name, x: pk.x, y: pk.y, s: pk.s, pk: pk.id, ent: pk.id }, 'amber'); render(true); });
    $$('#cvPane [data-uset]').forEach(b => b.onclick = () => { const u = P.units.find(x => x.id === b.dataset.uset); const k = +b.dataset.k; brigadeStep(P, u.id, k, u.name + ': ' + U_STEPS[k], 'phone call'); if (k === 3) { const key = P.id + ':' + u.id; (S.live.progress[key] = S.live.progress[key] || []).push({ t: tOf(P.id), s: u.b }); } render(true); });
    $$('#cvPane [data-rset]').forEach(b => b.onclick = () => { const u = P.units.find(x => x.id === b.dataset.rset); setRouteCond(P, u, $('#cvPane [data-rcond="' + u.id + '"]').value, $('#cvPane [data-rnote="' + u.id + '"]').value.trim()); render(true); });
    if (S.tab === 'edit') wireEdit(P); }
}
function convoyNowHTML(P, now, c) {
  const T = TLof(P.id);
  const lead = c.departed ? (c.stale ? 'No new position since ' + hhmm(c.fix) : c.backed ? 'At ' + P.from : c.arrived ? 'At ' + P.to : c.speed > 1 ? (c.cancelled ? 'Going back, ' : 'Moving, ') + Math.round(c.speed) + ' km/h' : 'Stopped at km ' + km(c.sL)) : 'At ' + P.from;
  const tailV = c.departed && !c.backed && !c.stale ? (T.sOf(c.n - 1, now) - T.sOf(c.n - 1, now - 1)) * 0.06 : 0;
  const tail = c.departed ? (c.stale ? '—' : c.backed ? 'At ' + P.from : c.cancelled ? (tailV < -1 ? 'Leading the way back, ' + Math.round(-tailV) + ' km/h' : 'Turning round at km ' + km(c.sT)) : c.arrived ? 'At ' + P.to : tailV > 1 ? 'Moving, ' + Math.round(tailV) + ' km/h · ' + km(c.sL - c.sT) + ' km behind the 1st' : 'Stopped at km ' + km(c.sT)) : 'At ' + P.from;
  let h = (c.cancelled ? '<div class="cancelbanner" style="margin-bottom:10px"><b>' + (c.backed ? 'CANCELLED — convoy back at ' + esc(P.from) : 'CANCELLED — convoy returning to ' + esc(P.from)) + '</b><span>' + hhmm(c.cancelled.t) + ' · ' + esc(c.cancelled.reason) + ' · at km ' + km(c.cancelled.s) + '</span><p>' + (c.backed ? 'All ' + c.n + ' vehicles back at ' + hhmm(c.cancelled.back) + '.' : 'Expected back about ' + (c.cancelled.back ? hhmm(c.cancelled.back) : '—') + '. Standing rule: any non-technical incident cancels the movement.') + '</p></div>' : '') + '<div class="box">' + stripHTML(P, now) + '</div>';
  h += '<dl class="kv"><dt>Moving or stopped</dt><dd><b>' + (!c.departed ? 'Not left yet' : c.backed ? 'Back at ' + esc(P.from) : c.cancelled ? (c.stopped ? 'Stopped (turning round)' : 'Returning to ' + esc(P.from)) : c.arrived ? 'Arrived' : c.stale ? 'Unknown — no new position' : c.speed > 1 ? 'Moving' : 'Stopped') + '</b></dd><dt>Where</dt><dd>' + (c.departed ? (c.arrived ? 'Arrived at ' + esc(P.to) + ' at ' + hhmm(T.arrived) : 'km ' + km(c.sL) + ' of ' + km(P.L) + ' · after ' + esc(c.prev.name) + ', before ' + esc(c.next.name)) : 'At ' + esc(P.from) + ', leaves ' + hhmm(T.dep)) + '</dd>'
    + '<dt>1st commander</dt><dd>' + esc(P.cmd1) + ' (vehicle 1) — ' + lead + '</dd><dt>2nd commander</dt><dd>' + esc(P.cmd2) + ' (vehicle ' + c.n + ') — ' + tail + '</dd>'
    + '<dt>Next checkpoint</dt><dd>' + (c.cancelled ? (c.backed ? '—' : 'None — returning to ' + esc(P.from) + (c.eta ? ', back about ' + hhmm(c.eta) : '')) : c.arrived ? '—' : esc(c.nextCP.id + ' ' + c.nextCP.name) + (c.eta ? ' · about ' + hhmm(c.eta) + ' <span class="faint">(planned speeds)</span>' : '')) + '</dd>'
    + (() => { const ce = eventsOf(P.id, now).filter(e => /commander \(/.test(e.by || '')); const l = ce[ce.length - 1]; return '<dt>Convoy last said</dt><dd>' + (l ? '<b>' + hhmm(l.t) + '</b> ' + esc(l.by.replace(/ \(.*\)/, '')) + ': ' + esc(l.text) : '—') + '</dd>'; })()
    + '<dt>Last GPS</dt><dd>' + (c.departed ? hhmm(c.fix) + (c.stale ? ' <span class="pill grey">not updating</span>' : '') : '—') + '</dd>'
    + '<dt>Call sign</dt><dd>' + esc(P.callsign) + '</dd><dt>Recovery</dt><dd>' + (P.recovery ? 'Vehicle ' + P.recovery + ' carries the tow and repair kit' : 'None planned') + '</dd><dt>Medical help</dt><dd>' + esc(P.medical) + '</dd></dl>';
  const clear = P.units.filter(u => stepOf(P.id, u.id, now) >= 3).length, back = P.units.filter(u => stepOf(P.id, u.id, now) >= 6).length, inpos = P.pickets.filter(pk => stepOf(P.id, pk.id, now) === 3).length;
  h += journeyHTML(P, now, c);
  h += '<div class="sec-title">Ground situation (updated by ' + esc(P.brigade.name) + ')</div>' + routeTableHTML(P, now, false) + '<div class="small" style="margin-top:6px">' + clear + ' of ' + P.units.length + ' BD team areas cleared · ' + back + ' of ' + P.units.length + ' BD teams back at the brigade<br>' + inpos + ' of ' + P.pickets.length + ' pickets in position</div>';
  h += '<div class="sec-title">Key moments</div><ul class="tl">' + keyMoments(P, now).map(m => '<li class="' + (m.done ? 'done' : '') + '"><span class="tm">' + (m.t !== null ? hhmm(m.t) : '--:--') + '</span>' + esc(m.text) + '</li>').join('') + '</ul>';
  return h;
}
function unitsHTML(P, now) {
  const T = TLof(P.id); let h = '<p class="small muted" style="margin-top:0">Each BD team clears its own area, places its pickets on high ground, then comes back to ' + esc(P.brigade.base) + '. ' + (CV.level === 'bde' ? 'Teams report to you; <b>you update the status and the route condition</b>, and every screen shows it.' : 'Every status here is set by ' + esc(P.brigade.name) + '.') + '</p><div class="sec-title" style="margin-top:0">Route condition</div>' + routeTableHTML(P, now, CV.level === 'bde');
  P.units.forEach((u, i) => {
    const k = stepOf(P.id, u.id, now); const st = stepTimes(P.id, u.id, now); const q = T.tracks[u.id].gps(now); const cu = clearedUpTo(P, u, now); const pct = Math.round((cu - u.a) / (u.b - u.a) * 100);
    const pks = P.pickets.filter(p => p.unit === u.id); const placed = pks.filter(p => stepOf(P.id, p.id, now) >= 3 && stepOf(P.id, p.id, now) < 5).length; const lu = lastUpdateOf(P, u.id, now);
    const red = openAlerts(P.id, now).filter(a => a.unit === u.id && a.sev === 'red').length;
    h += '<div class="box"' + (red ? ' style="border-color:var(--red)"' : '') + '><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><b style="color:' + UCOL[i % UCOL.length] + '">■</b> <b>' + esc(u.name) + '</b> <span class="small muted">' + esc(u.cdr) + ' · ' + u.strength + ' persons</span><div class="small">' + U_STEPS[k] + (st[k] !== undefined ? ' <span class="faint">since ' + hhmm(st[k]) + '</span>' : '') + (red ? ' <span class="pill red">' + red + ' open</span>' : '') + '</div></div><button class="tbtn" style="padding:4px 10px" data-show="' + q.x + ',' + q.y + '">Show</button></div>'
      + '<div class="small" style="margin-top:8px">Area km ' + km(u.a) + ' to ' + km(u.b) + ' · cleared up to km ' + km(cu) + '</div><div class="prog"><i style="width:' + pct + '%;background:' + UCOL[i % UCOL.length] + '"></i></div>'
      + '<div class="small">Pickets: ' + (pks.length ? placed + ' of ' + pks.length + ' in position' : 'none') + ' · ' + (k >= 1 && !(k >= 6 && now > T.tracks[u.id].end() + 1) ? 'GPS ' + hhmm(q.fix) + (q.v > 1 ? ', moving ' + Math.round(q.v) + ' km/h' : ', not moving') : 'at the brigade') + '</div>'
      + (lu ? '<div class="tiny muted" style="margin-top:4px">Last update ' + hhmm(lu.t) + ' by ' + esc(lu.by) + (lu.via && lu.via !== lu.by ? ' (from ' + esc(lu.via) + ')' : '') + ': ' + esc(evText(lu)) + '</div>' : '') + (CV.level === 'bde' && k < 6 ? '<div class="bigbtns" style="margin-top:8px"><button class="tbtn" data-uset="' + u.id + '" data-k="' + (k + 1) + '">Update: ' + esc(U_STEPS[k + 1]) + '</button></div>' : '') + '</div>';
  });
  return h;
}
function keyMoments(P, now) {
  const T = TLof(P.id); const ev = eventsOf(P.id, now); const f = re => { const e = ev.find(x => re.test(x.text)); return e ? e.t : null; };
  const out = []; const st = (ent, k) => stepTimes(P.id, ent, now)[k];
  out.push({ text: 'BD teams left the brigade', t: now >= T.t0 ? T.t0 : null, done: now >= T.t0 });
  const allC = P.units.every(u => stepOf(P.id, u.id, now) >= 3); out.push({ text: 'All BD team areas cleared', t: allC ? Math.max(...P.units.map(u => st(u.id, 3))) : null, done: allC });
  const allB = P.units.every(u => stepOf(P.id, u.id, now) >= 6); out.push({ text: 'All BD teams back at the brigade', t: allB ? Math.max(...P.units.map(u => st(u.id, 6))) : null, done: allB });
  out.push({ text: 'Convoy left ' + P.from + ' (planned ' + hhmm(P.dep) + ')', t: f(/ left .*\(vehicle GPS\)/), done: now >= T.dep });
  for (const cp of P.checkpoints) { const t = f(new RegExp('reached ' + cp.id + ' ')); out.push({ text: 'Reached ' + cp.id + ' ' + cp.name, t, done: t !== null }); }
  if (T.cancel && now >= T.cancel.t) { out.push({ text: 'CANCELLED (' + T.cancel.reason + ') at km ' + km(T.cancel.s), t: T.cancel.t, done: true }); out.push({ text: 'Back at ' + P.from, t: T.cancel.back && now >= T.cancel.back ? T.cancel.back : null, done: !!(T.cancel.back && now >= T.cancel.back) }); }
  else out.push({ text: 'Arrived at ' + P.to, t: T.arrived !== null && now >= T.arrived ? T.arrived : null, done: T.arrived !== null && now >= T.arrived });
  const back = P.pickets.every(pk => stepOf(P.id, pk.id, now) >= 5); out.push({ text: 'All pickets back at the brigade and counted', t: back ? Math.max(...P.pickets.map(pk => st(pk.id, 5) || 0)) : null, done: back });
  return out;
}
function picketItem(P, pk, now) {
  const T = TLof(P.id); const st = picketStatus(P, pk, now); const times = stepTimes(P.id, pk.id, now); const u = P.units.find(x => x.id === pk.unit); const tr = T.tracks[pk.id]; const q = tr.gps(now);
  const reps = eventsOf(P.id, now).filter(e => e.ent === pk.id && (e.kind === 'routine' || e.kind === 'live' || e.kind === 'report'));
  let h = '<li id="pk-' + pk.id + '" data-pk="' + pk.id + '" class="' + (S.openPk === pk.id ? 'open' : '') + '"><div class="lhead">' + IC.tri(PCOL[st.col]) + '<div class="grow"><b>' + pk.name + '</b> <span class="faint small">' + esc(u.name) + ' · km ' + km(pk.s) + ' · ' + pk.members.length + (pk.members.length === 1 ? ' person' : ' persons') + '</span><div class="small" style="color:' + PCOL[st.col] + '">' + esc(st.label) + '</div></div><span class="faint">' + (S.openPk === pk.id ? '▴' : '▾') + '</span></div><div class="lbody">';
  { const lu = eventsOf(P.id, now).filter(e => e.ent === pk.id && e.by === P.brigade.name).pop(); if (lu) h += '<div class="small" style="margin-bottom:6px">Status set by <b>' + esc(P.brigade.name) + '</b> at ' + hhmm(lu.t) + (lu.via && lu.via !== lu.by ? ' (reported by ' + esc(lu.via) + ')' : '') + '</div>'; }
  if (CV.level === 'bde') { const pend = pendingFor(P, pk.id, now); h += '<div class="bdectl"><div class="sec-title" style="margin-top:0">Update this picket</div><div class="bigbtns">' + (st.k < 5 ? '<button class="tbtn primary" data-pkset="' + pk.id + '" data-k="' + (st.k + 1) + '">Update: ' + esc(PK_STEPS[st.k + 1]) + '</button>' : '') + (st.k === 3 ? '<button class="tbtn" data-pkquiet="' + pk.id + '">Checked in: all quiet</button><button class="tbtn" data-pksilent="' + pk.id + '">Not answering</button>' : '') + '</div>' + (pend.length ? '<div class="tiny" style="color:var(--amber);margin-top:4px">' + pend.length + ' report from the field waiting at the top of your screen.</div>' : '') + '</div>'; }
  h += '<div class="small muted">Watching km ' + km(pk.watchA) + ' to ' + km(pk.watchB) + ' · reports every ' + P.rules.reportEvery + ' min by wireless phone to ' + esc(P.brigade.name) + '</div>';
  h += '<div class="sec-title">Day so far</div><ul class="tl">' + PK_STEPS.slice(1).map((s, i) => { const k = i + 1; const t = times[k]; return '<li class="' + (t !== undefined ? (st.k === k ? 'now' : 'done') : '') + '"><span class="tm">' + (t !== undefined ? hhmm(t) : '--:--') + '</span>' + s + '</li>'; }).join('') + '</ul>';
  h += '<div class="small">Reports received today: <b>' + reps.length + '</b>' + (reps.length ? ' · last ' + hhmm(reps[reps.length - 1].t) : '') + '</div>';
  h += '<div class="sec-title">Team vehicle</div><div class="small">' + tr.reg + ' · tracker ' + tr.tracker + ' · ' + (st.k === 0 ? 'at the brigade' : st.k === 5 && now > tr.end() ? 'back at the brigade' : 'GPS ' + hhmm(q.fix) + (q.v > 1 ? ', moving ' + Math.round(q.v) + ' km/h' : ', parked at the drop-off')) + ' <button class="tbtn" style="padding:3px 8px;margin-left:6px" data-show="' + q.x + ',' + q.y + '">Show</button></div>';
  const where = st.k === 0 ? 'At the brigade' : st.k >= 5 ? 'Back at the brigade' : st.k === 1 ? 'With the BD team' : 'With the picket';
  h += '<div class="sec-title">People (' + pk.members.length + ')</div><table class="t"><tr><th>#</th><th>Name</th><th>Role</th><th>Where</th></tr>' + pk.members.map((m, mi) => '<tr><td>' + (mi + 1) + '</td><td>' + esc(m.rank + ' ' + m.name) + '</td><td class="small">' + esc(m.role) + '</td><td class="small">' + where + '</td></tr>').join('') + '</table>';
  return h + '</div></li>';
}
function logItems(P, now) {
  const items = eventsOf(P.id, now).filter(e => e.kind !== 'field' || CV.level === 'bde').map(e => Object.assign({}, e));
  for (const a of alertsOf(P.id, now)) { if (isReportLevel(a)) { const cl = isClosed(a, now); if (cl) items.push({ t: cl.t, by: a.by, text: 'Closed: ' + a.title + '. ' + (cl.text || ''), kind: 'report' }); } else { items.push({ t: a.t, by: a.src, text: a.title + '. ' + a.body, sev: a.sev === 'red' ? 'red' : 'amber', kind: 'alert' }); const cl = isClosed(a, now); if (cl) items.push({ t: cl.t, by: a.src, text: 'Ended: ' + a.title + '. ' + (cl.text || ''), kind: 'alert' }); }
    for (const l of ['bde', 'sec']) { const k = ackOf(a, l); if (k && !(l === 'bde' && a.level === 'brigade')) items.push({ t: k.t, by: LVLNAME[l], text: 'Acknowledged: ' + a.title, kind: 'ack' }); } }
  const f = S.logFilter; return items.filter(e => f === 'all' || (f === 'alerts' && (e.kind === 'alert' || e.sev === 'red' || e.sev === 'amber' || e.kind === 'ack')) || (f === 'reports' && e.by !== 'GPS' && e.kind !== 'gps' && e.kind !== 'alert' && e.kind !== 'ack') || (f === 'convoy' && (e.kind === 'convoy' || /commander \(/.test(e.by || '')) ) || (f === 'gps' && (e.kind === 'gps' || e.by === 'GPS'))).sort((a, b) => b.t - a.t);
}
function openBrigadeUpdate(P) {
  const m = $('#modal'); let sev = 'info';
  m.innerHTML = '<div class="mbox" role="dialog" aria-modal="true"><h1 style="font-size:20px">Update for Movement Control</h1><p class="muted">Everything the BD teams, pickets and convoy report already reaches Movement Control. Use this for your own updates and decisions.</p><div class="mode" style="display:flex;gap:8px;margin:10px 0"><button class="bb light on" data-sev="info">Information</button><button class="bb light" data-sev="red">Needs attention</button></div><textarea id="bnote" placeholder="For example: BD team 3 still working near km 18; convoy to wait at CP1"></textarea><div class="bigbtns" style="margin-top:14px;justify-content:space-between"><button class="bb light" id="bcancel">Cancel</button><button class="bb next" id="bsend">Send</button></div></div>';
  m.classList.add('on');
  $$('[data-sev]', m).forEach(b => b.onclick = () => { sev = b.dataset.sev; $$('[data-sev]', m).forEach(x => { x.classList.toggle('on', x === b); x.style.outline = x === b ? '3px solid ' + (sev === 'red' ? 'var(--red)' : 'var(--navy)') : ''; }); });
  $('[data-sev="info"]', m).style.outline = '3px solid var(--navy)';
  $('#bcancel').onclick = () => m.classList.remove('on');
  $('#bsend').onclick = () => { const t = $('#bnote').value.trim(); if (!t) { $('#bnote').focus(); return; } const who = { name: P.brigade.name, id: P.brigade.id, level: 'brigade' }; if (sev === 'red') liveProblem(P.id, who, 'Brigade update', t, { ent: 'brigade' }); else liveEvent(P.id, P.brigade.name, 'To Movement Control: ' + t, { kind: 'brigade' }); m.classList.remove('on'); render(true); };
}

/* ---------- UNIT DASHBOARD (simple) ---------- */
const UV = { view: null, key: null };
function buildUnit(pid, uid) {
  const P = plan(pid); if (!P) return go('#/'); const u = P.units.find(x => x.id === uid); if (!u) return go('#/');
  if (UV.view) UV.view.destroy(); UV.key = pid + '/' + uid; UV.pid = pid; UV.uid = uid;
  const root = $('#unit'); root.innerHTML = '<div class="prpage"><div class="mapcol"><div class="mv"></div><div class="legend">' + legendHTML() + '</div></div><aside class="prside" id="unSide"></aside></div>';
  const mv = new MAPENG.MapView($('.mv', root), { coord: true }); UV.view = mv; mv.alwaysOver = true;
  const [x0, y0, x1, y1] = bbox(P.route.concat(P.pickets.map(k => [k.x, k.y])));
  requestAnimationFrame(() => mv.fitBox(x0, y0, x1, y1, 60));
  mv.hooks.over = V => drawPlan(V, P, tOf(P.id), { unit: uid, level: 'unit' });
  UV.lastHTML = '';
}
function renderUnit(force) {
  const P = plan(UV.pid); const u = P.units.find(x => x.id === UV.uid); const now = tOf(P.id); const T = TLof(P.id); const c = cstate(P, now); const i = P.units.indexOf(u); const col = UCOL[i % UCOL.length];
  const mine = P.pickets.filter(pk => pk.unit === u.id); const k = stepOf(P.id, u.id, now); const cu = clearedUpTo(P, u, now); const pct = Math.round((cu - u.a) / (u.b - u.a) * 100); const q = T.tracks[u.id].gps(now);
  const me = { name: u.name, id: u.id, level: 'unit' };
  let h = '<div class="hello" style="background:' + col + '1a"><b>' + esc(u.name) + ' — ' + esc(P.brigade.name) + '</b><p>Your area is km ' + km(u.a) + ' to km ' + km(u.b) + ' on the road for <b>' + esc(P.name) + '</b>. It is the <b style="color:' + col + '">coloured part</b> on the map. What you press here goes to the brigade and Movement Control at once.</p></div>';
  // the unit itself
  const nextU = ['We are moving to our area', 'We reached our area, clearing started', 'Our whole area is cleared', 'All our pickets are placed', 'We are moving back to the brigade', 'We are back at the brigade'];
  h += '<div class="big-title">Your team</div><div class="pcard"><div class="who"><div class="ic" style="background:' + col + '22">' + IC.sq(col) + '</div><div><b>' + U_STEPS[k] + '</b><div class="small muted">' + (k >= 1 && k < 6 ? 'Your vehicle GPS: km ' + km(SIM.nearestS(P.route, P.S, q.x, q.y).s) + ' at ' + hhmm(q.fix) : 'At ' + esc(P.brigade.base)) + '</div></div></div>'
    + '<div class="state">Cleared up to <b>km ' + km(cu) + '</b> of your area (' + pct + '%)</div><div class="prog big"><i style="width:' + pct + '%;background:' + col + '"></i></div><div class="bigbtns" style="margin-top:10px">'
    + (k === 2 ? '<button class="bb ok" id="uProg">✓ Cleared up to where we are now</button>' : '')
    + (k < 6 ? ((pw => pw ? '<div class="waitbde">⏳ Sent to the brigade at ' + hhmm(pw.t) + ': waiting for the brigade to update it.</div>' : '')(pendingFor(P, u.id, now).find(x => x.kind === 'step')) + '<button class="bb ' + (k === 2 ? 'light' : 'next') + '" id="uStep" data-k="' + (k + 1) + '">✔ ' + nextU[k] + '</button>') : '')
    + (k >= 1 && k < 6 ? '<button class="bb bad" data-prob="area">⚠ Problem in our area</button>' : '') + '</div>' + myProblems(P, now, u.id) + '</div>';
  // pickets
  h += '<div class="big-title">Your pickets (' + mine.length + ')</div>';
  if (!mine.length) h += '<div class="pcard muted">No pickets planned for your area.</div>';
  h += '<p class="small muted" style="margin:-4px 0 8px">Your pickets report straight to the brigade by wireless phone. You only mark when you have dropped them off.</p>';
  for (const pk of mine) {
    const st = picketStatus(P, pk, now);
    h += '<div class="pcard' + (st.col === 'red' ? ' problem' : '') + '"><div class="who"><div class="ic" style="background:' + PCOL[st.col] + '22">' + IC.tri(PCOL[st.col]) + '</div><div><b>' + pk.name + '</b><div class="small muted">' + pk.members.length + (pk.members.length === 1 ? ' person' : ' people') + ' · km ' + km(pk.s) + ' · watching km ' + km(pk.watchA) + '–' + km(pk.watchB) + '</div></div></div><div class="state">' + statusSentence(P, pk, st, now) + '</div>'
      + (st.k <= 1 ? ((pw => pw ? '<div class="waitbde">⏳ Sent to the brigade at ' + hhmm(pw.t) + ': waiting for the brigade to update it.</div>' : '')(pendingFor(P, pk.id, now)[0])) + '<div class="bigbtns"><button class="bb next" data-pkstep="' + pk.id + '" data-k="2">✔ We dropped them off at their place</button></div>' : '') + '</div>';
  }

  // convoy
  const where = !c.departed ? P.name + ' is at ' + P.from + '. It leaves at ' + hhmm(T.dep) + ' once all areas are clear.' : c.cancelled ? P.name + ' was CANCELLED' + (c.backed ? ' and is back at ' + P.from + '.' : ' and is going back to ' + P.from + '.') : c.arrived ? P.name + ' has arrived at ' + P.to + '. Bring your pickets back.' : c.stale ? 'No new position from ' + P.name + ' since ' + hhmm(c.fix) + '. Tell the brigade if your pickets see it.' : c.sL < u.a ? P.name + ' is coming. It is ' + km(u.a - c.sL) + ' km before your area.' : c.sL > u.b ? P.name + ' has passed your area.' : P.name + ' is in your area now (km ' + km(c.sL) + ').';
  h += '<div class="big-title">The convoy</div><div class="pcard"><div class="state" style="margin-top:0">' + esc(where) + '</div>' + stripHTML(P, now) + '<div class="bigbtns" style="margin-top:10px"><button class="bb bad" data-prob="convoy">' + IC.truck.replace('<svg', '<svg width="22" height="22"') + ' Problem with the convoy</button></div>' + myProblems(P, now, 'convoy') + '</div>';
  const sent = eventsOf(P.id, now).filter(e => e.by === u.name || e.via === u.name).slice(-8).reverse();
  h += '<div class="big-title">Your people (' + u.team.members.length + ')</div><div class="pcard"><div class="small">' + esc(u.team.cdr.rank + ' ' + u.team.cdr.name) + ' (commander) · ' + esc(u.team.cdr2.rank + ' ' + u.team.cdr2.name) + ' (2nd) · ' + mine.reduce((a, k) => a + k.members.length, 0) + ' on pickets</div><details data-keep="uppl"' + (S.keep && S.keep.uppl ? ' open' : '') + '><summary class="linkbtn">Show everyone</summary><table class="t"><tr><th>#</th><th>Name</th><th>Role</th><th>Where</th></tr>' + u.team.members.map((m, j) => '<tr><td>' + (j + 1) + '</td><td class="small">' + esc(m.rank + ' ' + m.name) + '</td><td class="small">' + esc(m.role) + '</td><td class="small">' + esc(memberWhere(P, m, now)) + '</td></tr>').join('') + '</table></details><div class="sec-title">Your vehicles</div>' + u.team.vehicles.map(v => '<div class="small">' + esc(v.type) + ' · ' + v.reg + ' · driver ' + esc(v.driver.rank + ' ' + v.driver.name) + '</div>').join('') + '</div>';
  h += '<div class="big-title">What you sent today</div><div class="pcard"><div class="log">' + (sent.length ? sent.map(e => '<div class="it"><span class="num faint">' + hhmm(e.t) + '</span><div>' + esc(e.text) + '</div></div>').join('') : '<span class="muted">Nothing yet.</span>') + '</div></div>';
  if (force || h !== UV.lastHTML) { const side = $('#unSide'); const sc = side.scrollTop; side.innerHTML = h; side.scrollTop = sc; UV.lastHTML = h;
    const us = $('#uStep'); if (us) us.onclick = () => { const kk = +us.dataset.k; fieldStep(P, u.id, kk, u.name + ': ' + U_STEPS[kk], u.name); if (kk === 3) fieldProgress(P, u, u.b, u.name); render(true); };
    const up = $('#uProg'); if (up) up.onclick = () => { const s = clamp(SIM.nearestS(P.route, P.S, q.x, q.y).s, u.a, u.b); fieldProgress(P, u, Math.max(s, cu), u.name); flash(up, 'Sent ✓'); render(true); };
    $$('#unSide [data-pkstep]').forEach(b => b.onclick = () => { const pk = P.pickets.find(x => x.id === b.dataset.pkstep); const kk = +b.dataset.k; fieldStep(P, pk.id, kk, pk.name + ': ' + PK_STEPS[kk], u.name); render(true); });
    $$('#unSide [data-pkok]').forEach(b => b.onclick = () => { const pk = P.pickets.find(x => x.id === b.dataset.pkok); liveEvent(P.id, u.name, pk.name + ' (by wireless phone): all quiet, nothing to report', { ent: pk.id, kind: 'live' }); flash(b, 'Sent ✓'); render(true); });
    $$('#unSide [data-prob]').forEach(b => b.onclick = () => openProblem(P, me, b.dataset.prob));
    $$('#unSide [data-solve]').forEach(b => b.onclick = () => { liveClose(b.dataset.solve, 'Problem solved', u.name, P.id); liveEvent(P.id, u.name, 'Problem solved: ' + b.dataset.title, { kind: 'live', ent: u.id }); render(true); });
  }
}
function statusSentence(P, pk, st, now) { if (st.k === 3) { const lr = lastReportOf(P.id, pk, now); const due = lr + P.rules.reportEvery; return st.col === 'amber' ? '<b style="color:var(--amber)">No report to the brigade for ' + Math.floor(now - lr) + ' minutes.</b>' : st.col === 'red' ? '<b style="color:var(--red)">' + esc(st.label) + '</b>' : 'In position. Last report ' + hhmm(lr) + '. Next report due ' + hhmm(due) + '.'; } return ['Still at the brigade.', 'Moving with you to the area.', 'Dropped off. Their spot is being cleared.', '', 'Coming back to the brigade.', 'Back at the brigade. Everyone counted.'][st.k]; }
function myProblems(P, now, ent) {
  const list = alertsOf(P.id, now).filter(a => isReportLevel(a) && (ent === 'convoy' ? a.ent === 'convoy' && a.level !== 'convoy' : ent === 'cmd' ? a.level === 'convoy' : a.ent === ent || a.pk === ent) && !isClosed(a, now));
  return list.map(a => { const b = ackOf(a, 'bde'), s = ackOf(a, 'sec'); return '<div class="sent' + (b && s ? ' seen' : '') + '"><b>' + esc(a.cat) + '</b> sent at ' + hhmm(a.t) + '.<br>' + (b ? 'Brigade has seen it (' + hhmm(b.t) + ') ✓' : 'Waiting for the brigade to see it…') + '<br>' + (s ? 'Movement Control has seen it (' + hhmm(s.t) + ') ✓' : 'Waiting for Movement Control to see it…') + '<div class="bigbtns" style="margin-top:8px"><button class="bb ok" data-solve="' + esc(a.id) + '" data-title="' + esc(a.cat) + '">✔ Problem solved</button></div></div>'; }).join('');
}
function flash(b, t) { /* the toast confirms the send; the button itself is redrawn */ }
function openProblem(P, who, ent) {
  const m = $('#modal'); let sel = null; const isConvoy = ent === 'convoy'; const pk = P.pickets.find(x => x.id === ent); const u = P.units.find(x => x.id === who.id) || P.units.find(x => pk && x.id === pk.unit);
  const opts = PROBLEMS.filter(([l]) => isConvoy || ent === 'area' ? l !== 'Picket not answering' : true);
  m.innerHTML = '<div class="mbox" role="dialog" aria-modal="true"><h1 style="font-size:20px">What is wrong' + (pk ? ' at ' + pk.name : isConvoy ? ' with ' + esc(P.name) : ' in your area') + '?</h1><p class="muted">Tap one. Then press the red button.</p><div class="tiles">' + opts.map(([l, ic]) => '<button class="tile" data-c="' + esc(l) + '">' + IC[ic] + l + '</button>').join('') + '</div><div id="cancelNote" class="warn" style="display:none"></div><label class="small muted" for="pnote">Anything to add? (you can leave this empty)</label><textarea id="pnote" placeholder="For example: three men on the hill near the bridge"></textarea><div class="bigbtns" style="margin-top:14px;justify-content:space-between"><button class="bb light" id="pcancel">Cancel</button><button class="bb bad" id="psend" disabled>Send to the brigade</button></div></div>';
  m.classList.add('on');
  $$('.tile', m).forEach(b => b.onclick = () => { $$('.tile', m).forEach(x => x.classList.remove('on')); b.classList.add('on'); sel = b.dataset.c; $('#psend').disabled = false; cancelHint(P, sel); });
  $('#pcancel').onclick = () => m.classList.remove('on');
  $('#psend').onclick = () => { if (!sel) return; const now = tOf(P.id); let where;
    if (pk) where = { x: pk.x, y: pk.y, s: pk.s, ent: pk.id, pk: pk.id, label: who.level === 'picket' ? '' : pk.name };
    else if (isConvoy) { const c = cstate(P, now); const p = SIM.atS(P.route, P.S, c.sL); where = { x: p.x, y: p.y, s: c.sL, ent: 'convoy', convoy: true, label: P.name + ' at km ' + km(c.sL) }; }
    else { const q = TLof(P.id).tracks[u.id].gps(now); const s = SIM.nearestS(P.route, P.S, q.x, q.y).s; where = { x: q.x, y: q.y, s, ent: u.id, label: u.name + ' at km ' + km(s) }; }
    const note = $('#pnote').value.trim(); liveProblem(P.id, who, sel, (where.label ? where.label + ': ' : '') + sel + (note ? ' — ' + note : ''), Object.assign(where, { label: '' })); m.classList.remove('on'); render(true); };
}

function openConvoyMessage(P) {
  const m = $('#modal');
  m.innerHTML = '<div class="mbox" role="dialog" aria-modal="true"><h1 style="font-size:20px">Message to ' + esc(P.name) + '</h1><p class="muted">The 1st and 2nd commanders see this on the convoy screen. Movement Control sees it in the log.</p><textarea id="cmsg" placeholder="For example: wait at CP1 until Unit 3 reports the road open"></textarea><div class="bigbtns" style="margin-top:14px;justify-content:space-between"><button class="bb light" id="ccancel">Cancel</button><button class="bb next" id="csend">Send to the convoy</button></div></div>';
  m.classList.add('on'); $('#ccancel').onclick = () => m.classList.remove('on');
  $('#csend').onclick = () => { const t = $('#cmsg').value.trim(); if (!t) { $('#cmsg').focus(); return; } liveEvent(P.id, P.brigade.name, 'To the convoy: ' + t, { kind: 'toConvoy' }); m.classList.remove('on'); render(true); };
}

/* ---------- CONVOY DASHBOARD (1st and 2nd commander) ---------- */
const CM = { view: null, key: null, who: 'cmd1' };
function buildCmd(pid) {
  const P = plan(pid); if (!P) return go('#/');
  if (CM.view) CM.view.destroy(); CM.key = pid; CM.pid = pid;
  const root = $('#cmd'); root.innerHTML = '<div class="prpage"><div class="mapcol"><div class="mv"></div><div class="legend">' + legendHTML() + '</div><button class="mapbtn on" id="cmFollow">Following our convoy</button></div><aside class="prside" id="cmSide"></aside></div>';
  const mv = new MAPENG.MapView($('.mv', root), { coord: true }); CM.view = mv; mv.alwaysOver = true; CM.follow = true;
  const [x0, y0, x1, y1] = bbox(P.route); requestAnimationFrame(() => mv.fitBox(x0, y0, x1, y1, 60));
  mv.hooks.over = V => drawPlan(V, P, tOf(P.id), { level: 'convoy' });
  $('#cmFollow').onclick = () => { CM.follow = !CM.follow; $('#cmFollow').classList.toggle('on', CM.follow); $('#cmFollow').textContent = CM.follow ? 'Following our convoy' : 'Follow our convoy'; };
  CM.lastHTML = '';
}
function renderCmd(force) {
  const P = plan(CM.pid); const now = tOf(P.id); const T = TLof(P.id); const c = cstate(P, now); const n = P.vehicles.length;
  const me = CM.who === 'cmd1' ? { name: '1st commander (' + P.cmd1 + ')', id: 'cmd1', level: 'convoy', v: 1 } : { name: '2nd commander (' + P.cmd2 + ')', id: 'cmd2', level: 'convoy', v: n };
  const q = T.tracks[P.id + ':V' + me.v].gps(now); const sMe = c.departed ? T.sOf(me.v - 1, q.fix) : 0;
  if (CM.follow && c.departed && CM.view) { if (CM.view.mode === '3d') { CM.view.cam.tx = q.x; CM.view.cam.ty = q.y; } else { CM.view.cx = q.x; CM.view.cy = q.y; CM.view.zoom = Math.max(CM.view.zoom, 4.5); CM.view.dirtyT = true; } }
  const cpHere = P.checkpoints.find(cp => Math.abs(cp.s - sMe) < 260);
  let h = '<div class="hello" style="background:#e8f0fe"><b>' + esc(P.name) + ' — convoy screen</b><p>' + esc(P.from) + ' to ' + esc(P.to) + '. What you press goes to ' + esc(P.brigade.name) + ' and Movement Control at once, with your GPS position.</p>'
    + '<div class="bigbtns" style="margin-top:10px"><button class="bb ' + (CM.who === 'cmd1' ? 'next' : 'light') + '" data-who="cmd1">I am the 1st commander (vehicle 1)</button><button class="bb ' + (CM.who === 'cmd2' ? 'next' : 'light') + '" data-who="cmd2">I am the 2nd commander (vehicle ' + n + ')</button></div></div>';
  const where = !c.departed ? 'We are at ' + P.from + '. We leave at ' + hhmm(T.dep) + ' when the brigade releases us.'
    : c.backed ? 'We are back at ' + P.from + '. The movement was cancelled.'
    : c.cancelled ? 'Going back to ' + P.from + '. GPS: ' + km(sMe) + ' km still to go.'
    : c.arrived ? 'We have arrived at ' + P.to + '.'
    : 'GPS: km ' + km(sMe) + ' of ' + km(P.L) + (cpHere ? ', at ' + cpHere.id + ' ' + cpHere.name : '') + '. ' + (c.stale ? 'Our position is not reaching the brigade right now; your reports will be kept and sent when the link comes back.' : 'Next checkpoint ' + c.nextCP.id + ' ' + c.nextCP.name + '.');
  if (c.cancelled) h += c.backed ? '<div class="relbox ok" style="margin-bottom:6px"><b>Movement cancelled at ' + hhmm(c.cancelled.t) + ' (' + esc(c.cancelled.reason) + ').</b> You are back at ' + esc(P.from) + '.</div>' : '<div class="cancelbanner"><b>MOVEMENT CANCELLED</b><span>' + hhmm(c.cancelled.t) + ' · ' + esc(c.cancelled.reason) + '</span><p>Turn round and go back to ' + esc(P.from) + ' now. The 2nd commander leads on the way back.</p></div>';
  h += '<div class="big-title">Where we are</div><div class="pcard"><div class="state" style="margin-top:0">' + esc(where) + '</div>' + stripHTML(P, now) + '</div>';
  // how we are (information)
  h += '<div class="big-title">Tell them how we are</div><div class="pcard"><div class="bigbtns">';
  if (c.cancelled) { h += c.backed ? '<button class="bb ok" data-say="Back at ' + esc(P.from) + '. All ' + n + ' vehicles in.">✓ Back at ' + esc(P.from) + ', all vehicles in</button>' : '<button class="bb ok" data-say="Turned round, going back to ' + esc(P.from) + '. All ' + n + ' vehicles together.">✓ Turned round, all together</button><button class="bb light" data-say="Going back, stopped at km ' + km(sMe) + ', all OK.">Stopped here, all OK</button>'; }
  else if (!c.departed) { const ready = eventsOf(P.id, now).filter(e => /^Ready to leave/.test(e.text) && e.by === me.name).pop(); const rel = T.events.find(e => e.kind === 'release' && (e.t <= now || S.release[P.id] != null));
    if (rel) h += '<div class="okmsg" style="width:100%"><b>The brigade released you at ' + hhmm(rel.t) + '. Move now.</b></div>';
    else if (ready) h += '<div class="okmsg" style="width:100%">✓ You told the brigade you are ready (' + hhmm(ready.t) + '). <b>Wait for the brigade to release you.</b> Planned departure ' + hhmm(P.dep) + '.</div>';
    else h += '<button class="bb ok" data-say="Ready to leave ' + esc(P.from) + ' with all ' + n + ' vehicles.">✓ Ready to leave, all ' + n + ' vehicles</button>'; }
  else if (c.arrived && !c.cancelled) h += '<button class="bb ok" data-say="Arrived at ' + esc(P.to) + '. All ' + n + ' vehicles in.">✓ Arrived, all vehicles in</button>';
  else {
    h += '<button class="bb ok" data-say="Moving, all OK.">✓ Moving, all OK</button><button class="bb light" data-say="Stopped at km ' + km(sMe) + ', all OK.">Stopped here, all OK</button>';
    if (cpHere) h += '<button class="bb ok" data-say="At ' + cpHere.id + ' ' + esc(cpHere.name) + ': all ' + n + ' vehicles in.">✓ At ' + cpHere.id + ', all vehicles in</button><button class="bb light" data-say="At ' + cpHere.id + ' ' + esc(cpHere.name) + ': some vehicles still behind.">At ' + cpHere.id + ', some still behind</button><button class="bb light" data-say="Leaving ' + cpHere.id + ' ' + esc(cpHere.name) + '.">Leaving ' + cpHere.id + '</button>';
  }
  h += '</div>';
  if (CM.who === 'cmd2' && c.departed && !c.arrived && !c.cancelled) h += '<div class="sec-title">2nd commander: staying with a vehicle</div><div class="bigbtns"><select id="cmVeh" class="bb light" style="min-height:48px">' + P.vehicles.slice(1, n - 1).map(v => '<option value="' + v.n + '" ' + (CM.veh === v.n ? 'selected' : '') + '>Vehicle ' + v.n + '</option>').join('') + '</select><button class="bb next" id="cmStay">I am staying with this vehicle</button><button class="bb ok" id="cmMoving">It is moving again</button></div>';
  h += '</div>';
  // problems
  h += '<div class="big-title">Something is wrong</div><div class="pcard"><div class="bigbtns"><button class="bb bad" id="cmProb">⚠ Report a problem</button></div>' + myProblems(P, now, 'cmd') + '</div>';
  // messages to the convoy
  const msgs = eventsOf(P.id, now).filter(e => e.kind === 'toConvoy' || e.kind === 'p2c' || e.kind === 'c2p').slice(-12).reverse();
  h += '<div class="big-title">Talk to a picket</div><div class="pcard"><div class="bigbtns"><select id="cmPk" class="bb light" style="min-height:48px">' + P.pickets.map(k => '<option value="' + k.id + '" ' + (CM.pk === k.id ? 'selected' : '') + '>' + k.name + ' (km ' + km(k.s) + ')</option>').join('') + '</select><button class="bb light" data-c2p="We are coming into your area.">We are coming</button><button class="bb light" data-c2p="We have passed you, thank you.">We have passed you</button><button class="bb light" data-c2p="Can you see anything on the road ahead of us?">Anything on the road ahead?</button></div></div>' + '<div class="big-title">Messages (brigade and pickets)</div><div class="pcard"><div class="log">' + (msgs.length ? msgs.map(e => '<div class="it"><span class="num faint">' + hhmm(e.t) + '</span><div><b>' + esc(e.kind === 'c2p' ? 'You → ' + (P.pickets.find(k => k.id === e.to) || {}).name : e.by) + '</b> ' + esc(e.text.replace(/^To the convoy: /, '')) + '</div></div>').join('') : '<span class="muted">No messages.</span>') + '</div></div>';
  const sent = eventsOf(P.id, now).filter(e => e.by === me.name).slice(-8).reverse();
  if (c.departed) { const tq = q.fix; h += '<div class="big-title">Our vehicles</div><div class="pcard"><table class="t"><tr><th>#</th><th>Vehicle</th><th>Speed</th><th>Fuel (est.)</th></tr>' + P.vehicles.map((v, i) => { const t = teleOf(P, i, tq); const nb = t.events.filter(e => e.kind === 'brake').length; return '<tr' + (v.n === me.v ? ' style="background:var(--blue-soft)"' : '') + '><td><b>' + v.n + '</b></td><td class="small">' + esc(v.type) + (v.n === me.v ? ' <b>(you)</b>' : '') + (nb ? ' <span class="pill amber">' + nb + ' sudden brake</span>' : '') + '</td><td class="num small">' + Math.round(t.spd) + ' km/h</td><td class="small">' + fuelBar(t.fuel) + '</td></tr>'; }).join('') + '</table><div class="tiny muted">From each vehicle\'s tracker. Fuel is worked out from distance driven until fuel senders are fitted.</div></div>'; }
  h += '<div class="big-title">Our people (' + P.crew.members.length + ')</div><div class="pcard"><div class="small">' + esc(P.crew.name) + ' · ' + esc(P.cmd1) + ' (1st) · ' + esc(P.cmd2) + ' (2nd)</div><details data-keep="cmppl"' + (S.keep && S.keep.cmppl ? ' open' : '') + '><summary class="linkbtn">Who is in which vehicle</summary>' + P.vehicles.map(v => { const ids = [v.dId, v.n === 1 ? P.c1Id : v.n === n ? P.c2Id : v.cId].concat(v.pIds).filter(Boolean); return '<div class="vbox' + (v.n === me.v ? ' mine' : '') + '"><div class="vhead"><b>Vehicle ' + v.n + '</b> · ' + esc(v.type) + '<span class="small muted" style="margin-left:auto">' + ids.length + '</span></div>' + ids.map(id => { const m = P.crew.members.find(x => x.id === id); return m ? '<div class="small vp"><span>' + esc(m.rank + ' ' + m.name) + '</span><span class="muted">' + (id === v.dId ? 'Driver' : m.role) + '</span></div>' : ''; }).join('') + '</div>'; }).join('') + '</details></div>';
  h += '<div class="big-title">What you sent today</div><div class="pcard"><div class="log">' + (sent.length ? sent.map(e => '<div class="it"><span class="num faint">' + hhmm(e.t) + '</span><div>' + esc(e.text) + '</div></div>').join('') : '<span class="muted">Nothing yet.</span>') + '</div></div>';
  if (force || h !== CM.lastHTML) { const side = $('#cmSide'); const sc = side.scrollTop; side.innerHTML = h; side.scrollTop = sc; CM.lastHTML = h;
    const pks = $('#cmPk'); if (pks) pks.onchange = () => { CM.pk = pks.value; };
    $$('#cmSide [data-c2p]').forEach(b => b.onclick = () => { const to = $('#cmPk').value; CM.pk = to; liveEvent(P.id, me.name, b.dataset.c2p, { kind: 'c2p', to }); render(true); });
    $$('#cmSide [data-who]').forEach(b => b.onclick = () => { CM.who = b.dataset.who; render(true); });
    $$('#cmSide [data-say]').forEach(b => b.onclick = () => { liveEvent(P.id, me.name, b.dataset.say, { kind: 'convoy' }); flash(b, 'Sent ✓'); render(true); });
    const vs = $('#cmVeh'); if (vs) vs.onchange = () => { CM.veh = +vs.value; };
    const st = $('#cmStay'); if (st) st.onclick = () => { const v = +$('#cmVeh').value; const p = SIM.atS(P.route, P.S, sMe); liveProblem(P.id, me, 'Staying with a damaged vehicle', 'Staying with vehicle ' + v + ' at km ' + km(sMe) + '. The rest of the convoy is going on with the 1st commander.', { x: p.x, y: p.y, s: sMe, ent: 'cmd', convoy: true }, 'amber'); render(true); };
    const mvb = $('#cmMoving'); if (mvb) mvb.onclick = () => { liveEvent(P.id, me.name, 'Vehicle ' + $('#cmVeh').value + ' moving again. Bringing it to the checkpoint.', { kind: 'convoy' }); flash(mvb, 'Sent ✓'); render(true); };
    $('#cmProb').onclick = () => openCmdProblem(P, me, sMe);
    $$('#cmSide [data-solve]').forEach(b => b.onclick = () => { liveClose(b.dataset.solve, 'Problem solved', me.name, P.id); liveEvent(P.id, me.name, 'Problem solved: ' + b.dataset.title, { kind: 'convoy' }); render(true); });
  }
}
function openCmdProblem(P, me, sMe) {
  const m = $('#modal'); let sel = null;
  const opts = PROBLEMS.filter(([l]) => l !== 'Picket not answering');
  m.innerHTML = '<div class="mbox" role="dialog" aria-modal="true"><h1 style="font-size:20px">What is wrong with the convoy?</h1><p class="muted">Tap one. Then press the red button. Your GPS position is sent with it.</p><div class="tiles">' + opts.map(([l, ic]) => '<button class="tile" data-c="' + esc(l) + '">' + IC[ic] + l + '</button>').join('') + '</div><div id="cancelNote" class="warn" style="display:none"></div><div id="vehPick" style="display:none"><label class="small muted">Which vehicle?</label><select id="pveh" class="bb light" style="min-height:44px;width:100%">' + P.vehicles.map(v => '<option value="' + v.n + '">Vehicle ' + v.n + (v.role ? ' (' + v.role + ')' : '') + '</option>').join('') + '</select></div><label class="small muted" for="pnote">Anything to add? (you can leave this empty)</label><textarea id="pnote" placeholder="For example: firing from the left side, near the bridge"></textarea><div class="bigbtns" style="margin-top:14px;justify-content:space-between"><button class="bb light" id="pcancel">Cancel</button><button class="bb bad" id="psend" disabled>Send to the brigade</button></div></div>';
  m.classList.add('on');
  $$('.tile', m).forEach(b => b.onclick = () => { $$('.tile', m).forEach(x => x.classList.remove('on')); b.classList.add('on'); sel = b.dataset.c; $('#psend').disabled = false; $('#vehPick').style.display = /Vehicle|Someone/.test(sel) ? '' : 'none'; cancelHint(P, sel); });
  $('#pcancel').onclick = () => m.classList.remove('on');
  $('#psend').onclick = () => { if (!sel) return; const p = SIM.atS(P.route, P.S, sMe); const veh = /Vehicle|Someone/.test(sel) ? ' (vehicle ' + $('#pveh').value + ')' : ''; const note = $('#pnote').value.trim(); liveProblem(P.id, me, sel, P.name + ' at km ' + km(sMe) + ': ' + sel + veh + (note ? ' — ' + note : ''), { x: p.x, y: p.y, s: sMe, ent: 'cmd', convoy: true }); m.classList.remove('on'); render(true); };
}

/* ---------- PICKET SCREEN (reports straight to the brigade; can talk to the convoy) ---------- */
const PKV = { view: null, key: null };
function buildPicket(pid, pkid) {
  const P = plan(pid); if (!P) return go('#/'); const pk = P.pickets.find(x => x.id === pkid); if (!pk) return go('#/');
  if (PKV.view) PKV.view.destroy(); PKV.key = pid + '/' + pkid; PKV.pid = pid; PKV.pkid = pkid;
  const root = $('#picket'); root.innerHTML = '<div class="prpage"><div class="mapcol"><div class="mv"></div><div class="legend">' + legendHTML('<div class="r"><span style="display:inline-block;width:20px;height:10px;background:#f9ab00;opacity:.7"></span>The stretch you watch</div>') + '</div></div><aside class="prside" id="pkSide"></aside></div>';
  const mv = new MAPENG.MapView($('.mv', root), { coord: true, style: 'terrain' }); PKV.view = mv; mv.alwaysOver = true;
  const a = SIM.atS(P.route, P.S, pk.watchA), b = SIM.atS(P.route, P.S, pk.watchB);
  const [x0, y0, x1, y1] = bbox([[a.x, a.y], [b.x, b.y], [pk.x, pk.y]]); requestAnimationFrame(() => mv.fitBox(x0 - 1500, y0 - 1500, x1 + 1500, y1 + 1500, 40));
  mv.hooks.over = V => drawPlan(V, P, tOf(P.id), { selPk: pkid, level: 'picket' });
  PKV.lastHTML = '';
}
function renderPicket(force) {
  const P = plan(PKV.pid); const pk = P.pickets.find(x => x.id === PKV.pkid); const now = tOf(P.id); const c = cstate(P, now); const st = picketStatus(P, pk, now);
  const u = P.units.find(x => x.id === pk.unit); const me = { name: pk.name, id: pk.id, level: 'picket' };
  let h = '<div class="hello" style="background:#fef7e0"><b>' + pk.name + ' — ' + esc(P.brigade.name) + '</b><p>You watch km ' + km(pk.watchA) + ' to km ' + km(pk.watchB) + ' of the road for <b>' + esc(P.name) + '</b> (the yellow part on the map). ' + esc(u.name) + ' brings you there. <b>You report straight to the brigade.</b></p></div>';
  const next = ['', '', 'We are in position on high ground', 'We are coming back', 'We are back at the brigade, everyone counted'];
  h += '<div class="big-title">How we are</div><div class="pcard' + (st.col === 'red' ? ' problem' : '') + '"><div class="who"><div class="ic" style="background:' + PCOL[st.col] + '22">' + IC.tri(PCOL[st.col]) + '</div><div><b>' + esc(PK_STEPS[st.k]) + '</b><div class="small muted">' + pk.members.length + (pk.members.length === 1 ? ' person' : ' people') + (st.k === 3 ? ' · report every ' + P.rules.reportEvery + ' min' : '') + '</div></div></div>'
    + '<div class="state">' + (st.k === 3 ? statusSentence(P, pk, st, now) : st.k <= 1 ? 'Waiting for ' + esc(u.name) + ' to bring you to your place.' : st.k === 2 ? 'Your spot is being cleared. Tell the brigade when you are in position.' : st.k === 4 ? 'Coming back to the brigade.' : 'Back at the brigade.') + '</div><div class="bigbtns">'
    + (st.k === 3 ? '<button class="bb ok" id="pkOk">✓ All quiet</button>' : '')
    + (st.k >= 2 && st.k < 5 ? ((pw => pw ? '<div class="waitbde">⏳ Sent to the brigade at ' + hhmm(pw.t) + ': waiting for the brigade to update it.</div>' : '')(pendingFor(P, pk.id, now)[0])) + '<button class="bb ' + (st.k === 3 ? 'light' : 'next') + '" id="pkStep" data-k="' + (st.k + 1) + '">' + (st.k === 3 ? 'Mark: ' : '✔ ') + next[st.k] + '</button>' : '')
    + (st.k >= 1 && st.k < 5 ? '<button class="bb bad" id="pkProb">⚠ Report a problem</button>' : '') + '</div>' + myProblems(P, now, pk.id) + '</div>';
  const d = c.departed ? pk.s - c.sL : null;
  const where = !c.departed ? P.name + ' has not left ' + P.from + ' yet (planned ' + hhmm(P.dep) + ').' : c.cancelled ? P.name + ' is CANCELLED and going back to ' + P.from + '.' : c.arrived ? P.name + ' has arrived at ' + P.to + '.' : c.stale ? 'No new GPS position from ' + P.name + ' since ' + hhmm(c.fix) + '. Tell the brigade if you see it.' : d > 0 ? P.name + ' is ' + km(d) + ' km away, coming towards you.' : d > -500 ? P.name + ' is passing you now.' : P.name + ' has passed you.';
  const talk = eventsOf(P.id, now).filter(e => (e.kind === 'c2p' && e.to === pk.id) || (e.kind === 'p2c' && e.by === pk.name)).slice(-8).reverse();
  h += '<div class="big-title">The convoy</div><div class="pcard"><div class="state" style="margin-top:0">' + esc(where) + '</div>' + stripHTML(P, now)
    + (c.departed && !c.arrived && !c.cancelled ? '<div class="sec-title">Tell the convoy</div><div class="bigbtns"><button class="bb light" data-p2c="All quiet in my area (km ' + km(pk.watchA) + '–' + km(pk.watchB) + ').">All quiet in my area</button><button class="bb light" data-p2c="I can see you passing me now.">I see you passing</button><button class="bb light" data-p2c="Slow down near km ' + km(pk.s) + ', people on the road.">Slow down, people on the road</button></div>' : '')
    + '<div class="sec-title">Messages with the convoy</div><div class="log">' + (talk.length ? talk.map(e => '<div class="it"><span class="num faint">' + hhmm(e.t) + '</span><div><b>' + (e.kind === 'p2c' ? 'You' : 'Convoy') + '</b> ' + esc(e.text) + '</div></div>').join('') : '<span class="muted">No messages yet.</span>') + '</div></div>';
  const sent = eventsOf(P.id, now).filter(e => e.by === pk.name || e.via === pk.name).slice(-8).reverse();
  h += '<div class="big-title">Who is on this picket (' + pk.members.length + ')</div><div class="pcard">' + peopleListHTML(pk.members, now) + '<div class="tiny muted">From ' + esc(u.name) + '. Brought out and collected by ' + esc(u.name) + ' vehicle ' + esc(pk.reg || '') + '.</div></div>';
  h += '<div class="big-title">What you sent today</div><div class="pcard"><div class="log">' + (sent.length ? sent.map(e => '<div class="it"><span class="num faint">' + hhmm(e.t) + '</span><div>' + esc(evText(e)) + '</div></div>').join('') : '<span class="muted">Nothing yet.</span>') + '</div></div>';
  if (force || h !== PKV.lastHTML) { const side = $('#pkSide'); const sc = side.scrollTop; side.innerHTML = h; side.scrollTop = sc; PKV.lastHTML = h;
    const ok = $('#pkOk'); if (ok) ok.onclick = () => { liveEvent(P.id, pk.name, 'All quiet, nothing to report (wireless phone to the brigade)', { ent: pk.id, kind: 'live' }); render(true); };
    const sp = $('#pkStep'); if (sp) sp.onclick = () => { const k = +sp.dataset.k; fieldStep(P, pk.id, k, pk.name + ': ' + PK_STEPS[k], pk.name); render(true); };
    const pb = $('#pkProb'); if (pb) pb.onclick = () => openProblem(P, me, pk.id);
    $$('#pkSide [data-p2c]').forEach(b => b.onclick = () => { liveEvent(P.id, pk.name, b.dataset.p2c, { kind: 'p2c', ent: pk.id }); render(true); });
    $$('#pkSide [data-solve]').forEach(b => b.onclick = () => { liveClose(b.dataset.solve, 'Problem solved', pk.name, P.id); liveEvent(P.id, pk.name, 'Problem solved: ' + b.dataset.title, { kind: 'live', ent: pk.id }); render(true); });
  }
}
function cancelHint(P, cat) { const el = $('#cancelNote'); if (!el) return; const c = cstate(P, tOf(P.id)); const moving = c.departed && !c.arrived && !c.cancelled; const will = cancelCats(P).includes(cat);
  el.style.display = moving ? '' : 'none'; el.className = will ? 'warn' : 'okmsg'; el.innerHTML = will ? '<b>This will cancel the convoy.</b> It will turn round and go back to ' + esc(P.from) + '.' : 'This is a technical problem. The convoy keeps going (drill: the 2nd commander stays with a damaged vehicle).'; }

/* ---------- movement telemetry ---------- */
function fuelBar(pct) { const col = pct < 10 ? 'var(--red)' : pct < 20 ? 'var(--amber)' : 'var(--green)'; return '<span class="fbar" title="' + Math.round(pct) + '%"><i style="width:' + clamp(pct, 0, 100) + '%;background:' + col + '"></i></span> <b class="num" style="color:' + (pct < 20 ? col : 'inherit') + '">' + Math.round(pct) + '%</b>'; }
function journeyHTML(P, now, c) {
  if (!c.departed) return '';
  const T = TLof(P.id); const n = P.vehicles.length; const q = T.tracks[P.id + ':V1'].lastFix(now);
  const tl = P.vehicles.map((v, i) => teleOf(P, i, q)); const low = tl.reduce((a, t, i) => t.fuel < tl[a].fuel ? i : a, 0);
  const brakes = tl.reduce((a, t) => a + t.events.filter(e => e.kind === 'brake').length, 0), over = tl.reduce((a, t) => a + t.events.filter(e => e.kind === 'overspeed').length, 0);
  const stops = stopsOf(P, now); const un = stops.filter(s => !s.planned && !s.turning).length;
  let h = '<div class="sec-title">Journey (from the vehicles\' trackers)</div><div class="tiles4">'
    + '<div><span>Speed now</span><b class="num">' + (c.stale ? '—' : Math.round(tl[0].spd)) + '</b><i>km/h · limit ' + (P.rules.speedLimit || 50) + '</i></div>'
    + '<div><span>Distance driven</span><b class="num">' + km(tl[0].odo) + '</b><i>km</i></div>'
    + '<div><span>Stops</span><b class="num">' + stops.length + '</b><i>' + un + ' unplanned</i></div>'
    + '<div' + (tl[low].fuel < 20 ? ' class="warnTile"' : '') + '><span>Lowest fuel</span><b class="num">' + Math.round(tl[low].fuel) + '%</b><i>vehicle ' + (low + 1) + ' (estimate)</i></div>'
    + '<div' + (brakes ? ' class="warnTile"' : '') + '><span>Sudden braking</span><b class="num">' + brakes + '</b><i>events</i></div>'
    + '<div' + (over ? ' class="warnTile"' : '') + '><span>Over-speed</span><b class="num">' + over + '</b><i>events</i></div></div>';
  if (stops.length) h += '<table class="t" style="margin-top:8px"><tr><th>Stopped</th><th>Where</th><th>How long</th><th></th></tr>' + stops.map(s => '<tr><td class="num">' + hhmm(s.t0) + '</td><td class="small">' + esc(s.where) + '</td><td class="num small">' + s.dur + ' min' + (s.open ? ' <span class="pill blue">now</span>' : '') + '</td><td>' + (s.planned ? '<span class="pill grey">planned halt</span>' : s.turning ? '<span class="pill red">turning back</span>' : '<span class="pill amber">unplanned</span>') + '</td></tr>').join('') + '</table>';
  return h;
}
function vehiclesHTML(P, now, c) {
  const T = TLof(P.id);
  let h = '<p class="small muted" style="margin-top:0">Speed, distance, stops and braking come from the GPS tracker in each vehicle. Fuel is an <b>estimate</b> from distance, vehicle type and idling, until read-only fuel senders are fitted. Tap a vehicle for details.</p>';
  h += '<table class="t vt"><tr><th>#</th><th>Vehicle</th><th>Speed</th><th>Fuel</th><th>km</th><th></th></tr>';
  P.vehicles.forEach((v, i) => {
    const tr = T.tracks[P.id + ':V' + v.n]; const q = tr.gps(now); const t = teleOf(P, i, q.fix); const ev = t.events; const nb = ev.filter(e => e.kind === 'brake').length, no = ev.filter(e => e.kind === 'overspeed').length, nf = ev.filter(e => e.kind === 'fuel').length;
    const state = !c.departed ? 'At ' + esc(P.from) : q.stale ? 'No new position' : t.spd > 1 ? Math.round(t.spd) + ' km/h' : 'Stopped';
    h += '<tr class="vrow' + (S.openVeh === v.n ? ' open' : '') + '" data-veh="' + v.n + '"><td><b>' + v.n + '</b></td><td><div class="vt-type">' + MILV.img(v.type, 40) + '<span>' + esc(MILV.name(v.type)) + '</span></div>' + (v.role ? '<div class="tiny" style="color:var(--navy);font-weight:700">' + v.role + '</div>' : '') + '<div class="tiny muted">' + v.reg + ' · ' + esc(v.driver || '') + '</div></td><td class="small num">' + state + '</td><td class="small">' + fuelBar(t.fuel) + '</td><td class="num small">' + km(t.odo) + '</td><td>' + (nb ? '<span class="pill amber" title="Sudden braking">' + nb + ' brake</span> ' : '') + (no ? '<span class="pill amber" title="Over-speed">' + no + ' speed</span> ' : '') + (nf ? '<span class="pill red" title="Fuel">fuel</span>' : '') + '</td></tr>';
    if (S.openVeh === v.n) h += '<tr class="vdet"><td colspan="6"><dl class="kv"><dt>Driver</dt><dd>' + esc(v.driver || '—') + '</dd><dt>Vehicle commander</dt><dd>' + esc(v.vcdr || '—') + '</dd><dt>Crew</dt><dd>' + (v.crew || 2) + ' persons</dd><dt>Tracker</dt><dd>' + v.tracker + ' · GPS ' + (c.departed ? hhmm(q.fix) : '—') + '</dd><dt>Fuel (estimate)</dt><dd>' + Math.round(t.fuelL) + ' L of ' + v.tankL + ' L · started at ' + Math.round(v.fuelStart) + '%</dd><dt>Uses about</dt><dd>' + v.l100 + ' L per 100 km [Assumption]</dd><dt>Top speed so far</dt><dd>' + Math.round(Math.max(0, ...Array.from(T.veh[i].spd.slice(0, Math.max(1, Math.floor(q.fix - SIM.DAY0)))))) + ' km/h</dd></dl>'
      + '<div class="sec-title">Events</div>' + (ev.length ? '<ul class="tl">' + ev.map(e => '<li class="done"><span class="tm">' + hhmm(e.t) + '</span>' + esc(e.text) + '</li>').join('') + '</ul>' : '<div class="small muted">No sudden braking, over-speed or fuel warnings.</div>') + '</td></tr>';
  });
  return h + '</table>';
}
/* ---------- people and vehicles (manifest) ---------- */
function peopleHTML(P, now) {
  const pc = peopleCount(P); const teamVeh = P.units.reduce((a, u) => a + u.team.vehicles.length, 0);
  const types = {}; for (const v of P.vehicles) types[v.type] = (types[v.type] || 0) + 1; for (const u of P.units) for (const v of u.team.vehicles) types[v.type] = (types[v.type] || 0) + 1;
  let h = '<div class="tiles4"><div><span>People</span><b class="num">' + pc.total + '</b><i>' + pc.crew + ' convoy · ' + pc.team + ' in teams</i></div><div><span>Vehicles</span><b class="num">' + (P.vehicles.length + teamVeh) + '</b><i>' + P.vehicles.length + ' convoy · ' + teamVeh + ' teams</i></div><div><span>BD teams</span><b class="num">' + P.units.length + '</b><i>' + esc(P.brigade.name) + '</i></div><div><span>Pickets</span><b class="num">' + P.pickets.length + '</b><i>' + P.pickets.reduce((a, k) => a + k.members.length, 0) + ' people</i></div></div>';
  h += '<div class="sec-title">Vehicles by type</div><div class="chips">' + Object.entries(types).map(([t, n]) => '<span class="pill grey">' + n + ' × ' + esc(t) + '</span>').join('') + '</div>';
  h += '<div class="sec-title">Convoy vehicles and crews</div><table class="t"><tr><th>#</th><th>Type</th><th>Driver</th><th>Commander</th><th>Crew</th></tr>' + P.vehicles.map(v => '<tr><td>' + v.n + '</td><td class="small">' + esc(v.type) + '<div class="tiny muted">' + v.reg + '</div></td><td class="small">' + esc(v.driver || '—') + '</td><td class="small">' + esc(v.vcdr || '—') + (v.role ? '<div class="tiny" style="color:var(--navy);font-weight:700">' + v.role + '</div>' : '') + '</td><td class="num">' + (v.crew || 2) + '</td></tr>').join('') + '</table>';
  h += '<div class="sec-title">BD teams (tap a team to see everyone)</div><ul class="list">';
  for (const u of P.units) { const t = u.team; const open = S.openTeam === u.id; const roles = {}; for (const m of t.members) roles[m.role] = (roles[m.role] || 0) + 1;
    h += '<li class="' + (open ? 'open' : '') + '"><div class="lhead" data-team="' + u.id + '"><b style="color:' + UCOL[P.units.indexOf(u) % UCOL.length] + '">■</b><div class="grow"><b>' + esc(t.name) + '</b> <span class="small muted">' + t.members.length + ' people · area km ' + km(u.a) + '–' + km(u.b) + '</span><div class="small">' + esc(t.cdr.rank + ' ' + t.cdr.name) + ' (commander) · ' + esc(t.cdr2.rank + ' ' + t.cdr2.name) + ' (2nd)</div></div><span class="faint">' + (open ? '▴' : '▾') + '</span></div>';
    if (open) h += '<div class="lbody" style="display:block"><div class="chips">' + Object.entries(roles).map(([r, n]) => '<span class="pill grey">' + n + ' ' + esc(r) + '</span>').join('') + '</div><div class="sec-title">Vehicles</div><table class="t">' + t.vehicles.map(v => '<tr><td class="small">' + esc(v.type) + '</td><td class="small">' + v.reg + '</td><td class="small">Driver ' + esc(v.driver.rank + ' ' + v.driver.name) + '</td></tr>').join('') + '</table><div class="sec-title">People (' + t.members.length + ')</div><table class="t"><tr><th>#</th><th>Name</th><th>Role</th><th>Where</th></tr>' + t.members.map((m, i) => '<tr><td>' + (i + 1) + '</td><td class="small">' + esc(m.rank + ' ' + m.name) + '</td><td class="small">' + esc(m.role) + '</td><td class="small">' + esc(memberWhere(P, m, now)) + '</td></tr>').join('') + '</table></div>';
    h += '</li>'; }
  h += '</ul><div class="sec-title">Pickets</div><table class="t"><tr><th>Picket</th><th>Team</th><th>People</th></tr>' + P.pickets.map(k => '<tr><td class="small"><b>' + k.name + '</b><div class="tiny muted">km ' + km(k.s) + '</div></td><td class="small">' + esc((P.units.find(u => u.id === k.unit) || {}).name) + '</td><td class="small">' + k.members.map(m => esc(m.rank + ' ' + m.name)).join(', ') + '</td></tr>').join('') + '</table>';
  return h;
}
/* ---------- brigade: update the plan (every dashboard reads the same plan) ---------- */
function editHTML(P, now, c) {
  const dis = c.departed ? ' disabled' : '';
  let h = '<p class="small muted" style="margin-top:0">Changes here are saved at once and show on every screen: Movement Control, BD teams, pickets and the convoy.</p>';
  h += '<div class="box"><h2>Convoy</h2><div class="pform" style="padding:0"><label>Name</label><input type="text" data-ed="name" value="' + esc(P.name) + '"><label>Short title</label><input type="text" data-ed="title" value="' + esc(P.title || '') + '"><label>Description</label><textarea data-ed="blurb" rows="3">' + esc(P.blurb || '') + '</textarea>'
    + '<div class="grid2"><div><label>Planned departure</label><input type="time" data-ed="dep" value="' + hhmm(P.dep) + '"' + dis + '></div><div><label>Speed limit (km/h)</label><input type="number" min="20" max="90" data-ed="speedLimit" value="' + (P.rules.speedLimit || 50) + '"></div></div>'
    + '<div class="grid2"><div><label>1st commander</label><input type="text" data-ed="cmd1" value="' + esc(P.cmd1) + '"></div><div><label>2nd commander</label><input type="text" data-ed="cmd2" value="' + esc(P.cmd2) + '"></div></div>' + (c.departed ? '<p class="note">The convoy has left, so the departure time can no longer change.</p>' : '') + '</div></div>';
  h += '<div class="box"><h2>Convoy vehicles</h2><table class="t edt"><tr><th>#</th><th>Type</th><th>Driver</th><th>Commander</th></tr>' + P.vehicles.map((v, i) => '<tr><td>' + v.n + '</td><td><select data-veh-type="' + i + '"' + dis + '>' + Object.keys(SIM.VSPEC).map(t => '<option ' + (t === v.type ? 'selected' : '') + '>' + t + '</option>').join('') + '</select></td><td><input type="text" data-veh-driver="' + i + '" value="' + esc(v.driver || '') + '"></td><td><input type="text" data-veh-cdr="' + i + '" value="' + esc(v.vcdr || '') + '"' + (i === 0 || i === P.vehicles.length - 1 ? ' disabled title="Set above as 1st / 2nd commander"' : '') + '></td></tr>').join('') + '</table></div>';
  for (const u of P.units) { const t = u.team; const open = S.openTeam === 'ed:' + u.id;
    h += '<div class="box"><div class="lhead" data-team="ed:' + u.id + '" style="padding:0;cursor:pointer;display:flex;justify-content:space-between"><h2 style="margin:0">' + esc(t.name) + ' · ' + t.members.length + ' people</h2><span class="faint">' + (open ? 'Hide ▴' : 'Edit people ▾') + '</span></div>';
    if (open) { h += '<div class="pform" style="padding:0"><div class="grid2"><div><label>Commander</label><input type="text" data-mem="' + t.cdr.id + '" value="' + esc(t.cdr.name) + '"></div><div><label>2nd commander</label><input type="text" data-mem="' + t.cdr2.id + '" value="' + esc(t.cdr2.name) + '"></div></div></div><table class="t edt" style="margin-top:8px"><tr><th>#</th><th>Rank</th><th>Name</th><th>Role</th><th></th></tr>'
      + t.members.slice(2).map((m, i) => { const onPk = P.pickedOn && P.pickedOn[m.id]; return '<tr><td>' + (i + 3) + '</td><td class="small">' + esc(m.rank) + '</td><td><input type="text" data-mem="' + m.id + '" value="' + esc(m.name) + '"></td><td class="small">' + esc(m.role) + (onPk ? '<div class="tiny muted">' + esc(P.pickets.find(k => k.id === onPk).name) + '</div>' : '') + '</td><td>' + (onPk ? '' : '<button class="x" data-rm="' + u.id + ':' + m.id + '" title="Remove from the team" aria-label="Remove ' + esc(m.name) + '">×</button>') + '</td></tr>'; }).join('')
      + '</table><div class="grid3" style="margin-top:8px"><select id="nr-' + u.id + '">' + ['Sep.', 'L/Nk.', 'Nk.', 'Hav.'].map(r => '<option>' + r + '</option>').join('') + '</select><input type="text" id="nn-' + u.id + '" placeholder="Name"><select id="nl-' + u.id + '">' + ['Escort', 'Mine clearance', 'BD operator', 'Medic', 'Signaller', 'Driver'].map(r => '<option>' + r + '</option>').join('') + '</select></div><button class="tbtn" style="margin-top:8px" data-add="' + u.id + '">+ Add person to ' + esc(t.name) + '</button>'; }
    h += '</div>'; }
  return h;
}
function wireEdit(P) {
  const pid = P.id; const T = () => TLof(pid);
  const saved = what => { liveEvent(pid, P.brigade.name, 'Updated by the brigade: ' + what, { kind: 'edit', toast: false }); showToast('✓ Saved. Every screen now shows: ' + esc(what)); render(true); };
  $$('#cvPane [data-ed]').forEach(el => el.onchange = () => { const k = el.dataset.ed; const v = el.value.trim();
    if (k === 'dep') { const [hh, mm] = v.split(':').map(Number); if (isNaN(hh)) return; P.dep = hh * 60 + mm; S.TL[pid] = SIM.buildTimeline(P, 0, S.release[pid], S.cancel[pid]); return saved('planned departure ' + v); }
    if (k === 'speedLimit') { P.rules.speedLimit = clamp(+v || 50, 20, 90); P._sopSpeed = false; S.TL[pid] = SIM.buildTimeline(P, 0, S.release[pid], S.cancel[pid]); return saved('speed limit ' + P.rules.speedLimit + ' km/h'); }
    if (k === 'cmd1') { P.cmd1 = v; P.vehicles[0].vcdr = v; return saved('1st commander ' + v); }
    if (k === 'cmd2') { P.cmd2 = v; P.vehicles[P.vehicles.length - 1].vcdr = v; return saved('2nd commander ' + v); }
    P[k] = v; if (k === 'name' || k === 'title') { HOME.built = false; refreshRoles(); } saved(k === 'blurb' ? 'description' : k + ' "' + v + '"'); });
  $$('#cvPane [data-veh-type]').forEach(el => el.onchange = () => { const v = P.vehicles[+el.dataset.vehType]; v.type = el.value; const sp = SIM.VSPEC[v.type]; v.tankL = sp[0]; v.l100 = sp[1]; S.TL[pid] = SIM.buildTimeline(P, 0, S.release[pid], S.cancel[pid]); saved('vehicle ' + v.n + ' is now a ' + v.type); });
  $$('#cvPane [data-veh-driver]').forEach(el => el.onchange = () => { const v = P.vehicles[+el.dataset.vehDriver]; v.driver = el.value.trim(); saved('vehicle ' + v.n + ' driver ' + v.driver); });
  $$('#cvPane [data-veh-cdr]').forEach(el => el.onchange = () => { const v = P.vehicles[+el.dataset.vehCdr]; v.vcdr = el.value.trim(); saved('vehicle ' + v.n + ' commander ' + v.vcdr); });
  $$('#cvPane [data-mem]').forEach(el => el.onchange = () => { for (const u of P.units) { const m = u.team.members.find(x => x.id === el.dataset.mem); if (m) { const old = m.name; m.name = el.value.trim(); return saved(u.team.name + ': ' + m.rank + ' ' + old + ' → ' + m.name); } } });
  $$('#cvPane [data-rm]').forEach(el => el.onclick = () => { const [uid, mid] = el.dataset.rm.split(':'); const u = P.units.find(x => x.id === uid); const i = u.team.members.findIndex(m => m.id === mid); if (i < 0) return; const m = u.team.members[i]; if (!confirm('Remove ' + m.rank + ' ' + m.name + ' from ' + u.team.name + '?')) return; u.team.members.splice(i, 1); saved(u.team.name + ': removed ' + m.rank + ' ' + m.name + ' (' + u.team.members.length + ' people now)'); });
  $$('#cvPane [data-add]').forEach(el => el.onclick = () => { const uid = el.dataset.add; const u = P.units.find(x => x.id === uid); const name = $('#nn-' + uid).value.trim(); if (!name) { $('#nn-' + uid).focus(); return; } const m = { id: 'M' + Date.now() + Math.floor(Math.random() * 1000), rank: $('#nr-' + uid).value, name, role: $('#nl-' + uid).value }; u.team.members.push(m); saved(u.team.name + ': added ' + m.rank + ' ' + m.name + ' (' + u.team.members.length + ' people now)'); });
}
/* ---------- small people lists for the field screens ---------- */
function peopleListHTML(list, now, P) { return '<table class="t"><tr><th>#</th><th>Name</th><th>Role</th></tr>' + list.map((m, i) => '<tr><td>' + (i + 1) + '</td><td class="small">' + esc(m.rank + ' ' + m.name) + '</td><td class="small">' + esc(m.role) + (P && P.pickedOn && P.pickedOn[m.id] ? '<div class="tiny muted">' + esc(P.pickets.find(k => k.id === P.pickedOn[m.id]).name) + '</div>' : '') + '</td></tr>').join('') + '</table>'; }

document.addEventListener('toggle', e => { const d = e.target; if (d && d.dataset && d.dataset.keep) { S.keep = S.keep || {}; S.keep[d.dataset.keep] = d.open; } }, true);
/* ---------- PLAN A NEW CONVOY (Movement Control) ---------- */
const PL = { view: null, D: null };
const PSTEPS = ['Brigade', 'Route', 'Checkpoints', 'BD teams', 'Pickets', 'Convoy', 'Alerts', 'Save'];
function newDraft() {
  const dep = 10 * 60 + 30;
  const n = S.plans.length + 1;
  const B = SIM.BRIGADES[0], b = SIM.baseByName(B.base);
  return { step: 0, mode: null, brigadeId: B.id, stops: [{ x: b.x, y: b.y, name: B.base }], checkpoints: [], units: SIM.TEAM_KEYS.map(k => ({ teamKey: k, toKm: null, laterBy: 0 })), title: '', blurb: '', vtypes: {}, crewKey: '1', c1Id: null, c2Id: null, pickets: [], name: 'Convoy ' + n, code: 'MV-' + String(n).padStart(2, '0') + '/D', dep, cargo: SIM.CARGO[0], nVehicles: 6, cmd1: 'Capt. ', cmd2: 'Lt. ', callsign: 'BLUE ' + n, recovery: 5, medical: B.base, rules: Object.assign({}, SIM.DEFAULT_RULES, { cancelOn: SIM.CANCEL_ON.slice() }), route: null, S: null, L: 0 };
}
function recalcRoute() { const D = PL.D; if (D.stops.length >= 2) { D.route = SIM.buildRoute(D.stops); D.S = SIM.cum(D.route); D.L = D.S[D.S.length - 1]; for (const c of D.checkpoints) { c.s = SIM.nearestS(D.route, D.S, c.x, c.y).s; } } else { D.route = null; D.L = 0; } }
function placeName(x, y) { const W = MAPENG.world(); const all = W.settlements.concat(W.bases); let best = null, bd = 1500; for (const s of all) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } } return best ? best.name : null; }
function buildPlan() {
  if (PL.view) PL.view.destroy(); PL.D = newDraft();
  const root = $('#plan'); root.innerHTML = '<div class="ppage"><div class="mapcol"><div class="mv"></div><div class="hint" id="plHint"></div></div><aside class="side"><div class="head"><button class="back" id="plBack">' + IC.back + ' Back to the dashboard</button><h1>Plan a new convoy</h1><div class="muted small">Work through the steps. Everything you click on the map is saved in the plan.</div></div><nav class="steps" id="plSteps"></nav><div class="pform" id="plForm"></div><div class="pfoot"><button class="tbtn" id="plPrev">Back</button><button class="tbtn primary" id="plNext">Next</button></div></aside></div>';
  $('#plBack').onclick = () => go('#/');
  const mv = new MAPENG.MapView($('.mv', root), { coord: true, style: 'terrain' }); PL.view = mv; mv.alwaysOver = true;
  requestAnimationFrame(() => mv.fitBox(0, 0, GEN.W, GEN.H, 10));
  mv.hooks.over = drawDraft; mv.hooks.click = planClick;
  $('#plPrev').onclick = () => { if (PL.D.step > 0) { PL.D.step--; autoMode(); renderPlan(); } };
  $('#plNext').onclick = () => { if (PL.D.step < PSTEPS.length - 1) { PL.D.step++; autoMode(); renderPlan(); } else savePlan(); };
  renderPlan();
}
function autoMode() { const D = PL.D; D.mode = D.step === 1 ? (D.stops.length === 1 ? 'B' : null) : D.step === 2 ? 'cp' : D.step === 4 ? 'pk' : null; }
function hint() { const D = PL.D; const m = D.mode; return m === 'A' ? 'Click on the map where the convoy starts (point A)' : m === 'B' ? 'Click on the map where the convoy ends (point B)' : m === 'via' ? 'Click a place the route must pass through' : m === 'cp' ? (D.route ? 'Click on the blue route to add a checkpoint' : 'Draw the route first') : m === 'pk' ? (D.route ? 'Click where a picket will sit' : 'Draw the route first') : (m && m.startsWith('split') ? 'Click on the route where this BD team\'s area ends' : ''); }
function planClick(w) {
  if (!w) return; const D = PL.D; const [x, y] = w; const m = D.mode;
  if (m === 'A') { D.stops[0] = { x, y, name: placeName(x, y) || 'Point A' }; D.mode = D.stops.length > 1 ? null : 'B'; }
  else if (m === 'B') { const s = { x, y, name: placeName(x, y) || 'Point B', straight: false }; if (D.stops.length >= 2) D.stops[D.stops.length - 1] = s; else D.stops[1] = s; D.mode = null; }
  else if (m === 'via') { D.stops.splice(D.stops.length - 1, 0, { x, y, name: placeName(x, y) || 'Via point', straight: false }); D.mode = null; }
  else if (m === 'cp' && D.route) { const r = SIM.nearestS(D.route, D.S, x, y); if (r.d > 600) { flashHint('Click closer to the blue route'); return; } const p = SIM.atS(D.route, D.S, r.s); D.checkpoints.push({ x: p.x, y: p.y, s: r.s, name: placeName(p.x, p.y) || 'Km ' + km(r.s) + ' post', halt: 10 }); D.checkpoints.sort((a, b) => a.s - b.s); }
  else if (m && m.startsWith('split') && D.route) { const i = +m.slice(5); const r = SIM.nearestS(D.route, D.S, x, y); if (r.d > 600) { flashHint('Click closer to the blue route'); return; } D.units[i].toKm = +(r.s / 1000).toFixed(1); fixSplits(); D.mode = null; }
  else if (m === 'pk' && D.route) { const r = SIM.nearestS(D.route, D.S, x, y); if (r.d > 3000) { flashHint('That is more than 3 km from the route'); return; } D.pickets.push({ x, y, s: r.s, strength: 1, unitIdx: null }); D.pickets.sort((a, b) => a.s - b.s); }
  else return;
  if (m === 'A' || m === 'B' || m === 'via') { const had = !!D.route; recalcRoute(); if (!had && D.route) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of D.route) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } PL.view.fitBox(x0 - 2000, y0 - 2000, x1 + 2000, y1 + 2000, 40); } }
  renderPlan();
}
function flashHint(t) { const h = $('#plHint'); h.textContent = t; h.style.background = '#d93025'; setTimeout(() => { h.style.background = ''; h.textContent = hint(); }, 1600); }
function crewBlock(D) {
  const crews = SIM.crewsOf(D.brigadeId); const crew = crews.find(c => c.key === D.crewKey) || crews[0]; D.crewKey = crew.key;
  if (!crew.members.some(m => m.id === D.c1Id)) D.c1Id = crew.cdr.id; if (!crew.members.some(m => m.id === D.c2Id) || D.c2Id === D.c1Id) D.c2Id = crew.cdr2.id;
  const n = D.nVehicles; const types = Array.from({ length: n }, (_, k) => D.vtypes[k + 1] || SIM.defVType(n, k + 1, SIM.cargoTypeOf(D.cargo)));
  const seats = SIM.assignCrew(crew, n, types, D.c1Id, D.c2Id); const nm = id => { const m = crew.members.find(x => x.id === id); return m ? m.rank + ' ' + m.name : '<span class="muted">(not enough people)</span>'; };
  const opts = (sel, not) => crew.members.filter(m => m.id !== not).map(m => '<option value="' + m.id + '" ' + (m.id === sel ? 'selected' : '') + '>' + esc(m.rank + ' ' + m.name) + ' — ' + esc(m.role) + '</option>').join('');
  const short = seats.filter(s => !s.dId).length;
  return '<div class="crewbox"><label style="margin-top:0">Convoy crew (the people who go in the vehicles)</label><div class="grid2"><select id="fCrew">' + crews.map(c => '<option value="' + c.key + '" ' + (c.key === crew.key ? 'selected' : '') + '>' + esc(c.name) + ' (' + c.members.length + ' people)</option>').join('') + '</select><div><input type="number" min="4" max="120" id="fCrewN" value="' + crew.members.length + '" aria-label="Number of people in the crew"></div></div>'
    + '<div class="grid2"><div><label>1st commander (vehicle 1, leads)</label><select id="fC1">' + opts(D.c1Id, D.c2Id) + '</select></div><div><label>2nd commander (last vehicle)</label><select id="fC2">' + opts(D.c2Id, D.c1Id) + '</select></div></div>'
    + '<p class="tiny muted" style="margin:4px 0">Filled in automatically from ' + esc(crew.name) + '. The brigade can change any name later in its Update tab.</p>'
    + '<table class="t"><tr><th>#</th><th>Vehicle</th><th>Driver</th><th>Commander</th><th>People</th></tr>' + seats.map((s, i) => '<tr><td>' + (i + 1) + '</td><td class="small">' + esc(types[i]) + '</td><td class="small">' + nm(s.dId) + '</td><td class="small">' + nm(s.cId) + (i === 0 ? '<div class="tiny" style="color:var(--navy);font-weight:700">1st commander</div>' : i === n - 1 ? '<div class="tiny" style="color:var(--navy);font-weight:700">2nd commander</div>' : '') + '</td><td class="num small">' + ((s.dId ? 1 : 0) + (s.cId ? 1 : 0) + s.pIds.length) + '</td></tr>').join('') + '</table>'
    + (short ? '<p class="warn small">' + short + ' vehicle' + (short > 1 ? 's have' : ' has') + ' no driver. Add people to the crew or choose fewer vehicles.</p>' : '') + '</div>';
}
function fixSplits() { const D = PL.D; const L = D.L / 1000; let prev = 0; D.units.forEach((p, i) => { if (i === D.units.length - 1) { p.toKm = null; return; } if (p.toKm == null || p.toKm <= prev + 0.3) p.toKm = +(prev + (L - prev) / (D.units.length - i)).toFixed(1); p.toKm = Math.min(p.toKm, L - 0.3 * (D.units.length - 1 - i)); prev = p.toKm; }); }
function sectorOf(i) { const D = PL.D; const a = i === 0 ? 0 : D.units[i - 1].toKm * 1000; const b = D.units[i].toKm == null ? D.L : D.units[i].toKm * 1000; return [a, b]; }
function picketUnit(pk) { const D = PL.D; if (pk.unitIdx != null && pk.unitIdx < D.units.length) return pk.unitIdx; for (let i = 0; i < D.units.length; i++) { const [a, b] = sectorOf(i); if (pk.s >= a && pk.s <= b) return i; } return D.units.length - 1; }
function drawDraft(V) {
  const D = PL.D; const g = V.g;
  if (D.route) { const fake = { route: D.route, S: D.S, L: D.L, _runs: null }; if (D.step >= 3) D.units.forEach((p, i) => { const [a, b] = sectorOf(i); band(V, fake, a, b, UCOL[i % UCOL.length], 0.35, 22); }); drawRoute(V, fake, 0); }
  D.stops.forEach((s, i) => { if (i === 0) pin(V, s.x, s.y, 'A', '#0b8043'); else if (i === D.stops.length - 1 && D.stops.length > 1) pin(V, s.x, s.y, 'B', '#d93025'); else { const p = V.toScreen(s.x, s.y, 4); if (p) { g.fillStyle = '#fff'; g.strokeStyle = '#1d3f6e'; g.lineWidth = 2.5; g.beginPath(); g.arc(p[0], p[1], 8, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#1d3f6e'; g.font = '700 10px system-ui'; g.textAlign = 'center'; g.fillText(String(i), p[0], p[1] + 3.5); g.textAlign = 'left'; } } });
  D.checkpoints.forEach((c, i) => { const p = V.toScreen(c.x, c.y, 4); if (p) tag(V, p, 'CP' + (i + 1), '#fff', '#1d3f6e', '#1d3f6e'); });
  D.pickets.forEach((pk, i) => { const p = V.toScreen(pk.x, pk.y, 5); if (!p) return; if (D.route) { const d = SIM.atS(D.route, D.S, pk.s); const q = V.toScreen(d.x, d.y, 3); if (q) { g.save(); g.setLineDash([3, 3]); g.strokeStyle = 'rgba(60,64,67,.6)'; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); g.restore(); } } g.fillStyle = '#188038'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(p[0], p[1] - 10); g.lineTo(p[0] + 10, p[1] + 7); g.lineTo(p[0] - 10, p[1] + 7); g.closePath(); g.fill(); g.stroke(); g.font = '700 11px system-ui'; g.lineWidth = 3; g.strokeStyle = '#fff'; g.strokeText('P' + (i + 1), p[0] + 12, p[1] + 4); g.fillStyle = '#188038'; g.fillText('P' + (i + 1), p[0] + 12, p[1] + 4); V.hit(p[0], p[1], 12, '<b>Picket ' + (i + 1) + '</b><br>Ground ' + Math.round(MAPENG.elev(pk.x, pk.y)) + ' m · ' + Math.round(SIM.nearestS(D.route, D.S, pk.x, pk.y).d) + ' m from the route'); });
}
function renderPlan() {
  const D = PL.D; const f = $('#plForm'); let h = '';
  $('#plSteps').innerHTML = PSTEPS.map((s, i) => '<button data-i="' + i + '" class="' + (i === D.step ? 'on' : (stepOk(i) ? 'ok' : '')) + '"><i>' + (stepOk(i) && i !== D.step ? '✓' : i + 1) + '</i>' + s + '</button>').join('');
  $$('#plSteps button').forEach(b => b.onclick = () => { D.step = +b.dataset.i; autoMode(); renderPlan(); });
  const total = D.route ? SIM.travelMin(D.route) : 0;
  if (D.step === 0) {
    const B = SIM.BRIGADES.find(b => b.id === D.brigadeId);
    h += '<h2>1. Brigade</h2><p class="note">The brigade sends its BD teams to clear the route. The convoy leaves from the brigade once all BD teams are back. Point A is the brigade\'s base. Everyone reports to the brigade.</p><label>Brigade</label><select id="fBde">' + SIM.BRIGADES.map(b => '<option value="' + b.id + '" ' + (b.id === D.brigadeId ? 'selected' : '') + '>' + esc(b.name) + ' — ' + esc(b.cdr) + ', ' + esc(b.base) + '</option>').join('') + '</select>'
      + '<div class="okmsg">The convoy will leave from <b>' + esc(B.base) + '</b>. You add or remove BD teams in step 4.</div>';
  } else if (D.step === 1) {
    h += '<h2>2. Route</h2><p class="note">A is the brigade base. Click on the map to set the end (B). The route follows roads automatically. Add stops on the way to force the route through a place.</p>';
    h += '<div class="mode"><button data-m="B" class="' + (D.mode === 'B' ? 'on' : '') + '">' + (D.stops.length > 1 ? 'Move' : 'Set') + ' end (B)</button><button data-m="via" class="' + (D.mode === 'via' ? 'on' : '') + '" ' + (D.stops.length < 2 ? 'disabled' : '') + '>Add a stop on the way</button></div>';
    D.stops.forEach((s, i) => { const lab = i === 0 ? 'A' : i === D.stops.length - 1 && D.stops.length > 1 ? 'B' : 'Stop ' + i; h += '<div class="item"><div class="ih"><div><b>' + lab + '</b> · ' + esc(s.name) + '<div class="tiny muted">ground ' + Math.round(MAPENG.elev(s.x, s.y)) + ' m</div></div>' + (i > 0 && i < D.stops.length - 1 ? '<button class="x" data-delstop="' + i + '" title="Remove">×</button>' : '') + '</div>' + '</div>'; });
    if (D.route) { const off = D.route.filter(p => p[2] === 'offroad').length; h += '<div class="summary" style="margin-top:10px"><div><span class="small muted">Distance</span><b>' + km(D.L) + ' km</b></div><div><span class="small muted">Driving time at planned speeds</span><b>' + Math.round(total) + ' min</b></div></div><p class="note">Planned speeds: highway ' + SIM.SPEED.highway + ', main road ' + SIM.SPEED.primary + ', minor road ' + SIM.SPEED.secondary + ', track ' + SIM.SPEED.track + ', off-road ' + SIM.SPEED.offroad + ' km/h [Assumption — set by the client]. ' + (off > 2 ? 'Includes off-road driving (dashed).' : '') + '</p>'; }
  } else if (D.step === 2) {
    h += '<h2>3. Checkpoints</h2><p class="note">Click on the route to add a checkpoint. The convoy halts at each one for the time you set; the 1st commander keeps moving between them.</p>';
    if (!D.route) h += '<div class="warn">Draw the route first (step 2).</div>';
    D.checkpoints.forEach((c, i) => { h += '<div class="item"><div class="ih"><b>CP' + (i + 1) + '</b><span class="small muted">km ' + km(c.s) + '</span><button class="x" data-delcp="' + i + '">×</button></div><div class="grid2"><div><label>Name</label><input type="text" data-cpname="' + i + '" value="' + esc(c.name) + '"></div><div><label>Halt (minutes)</label><input type="number" min="0" max="120" data-cphalt="' + i + '" value="' + c.halt + '"></div></div></div>'; });
    if (D.route && !D.checkpoints.length) h += '<p class="note">No checkpoints yet.</p>';
  } else if (D.step === 3) {
    h += '<h2>4. BD teams and their areas</h2><p class="note">Each BD team clears its own part of the route, places its pickets, then returns to the brigade. Areas start split equally; use “Set end on map” to move a boundary.</p>';
    if (!D.route) h += '<div class="warn">Draw the route first (step 2).</div>';
    else { fixSplits(); D.units.forEach((u, i) => { const [a, b] = sectorOf(i);
      const roster = SIM.teamsOf(D.brigadeId); const tm = roster.find(t => t.key === u.teamKey) || roster[0]; const op = PL.openTeam === u.teamKey;
      h += '<div class="item"><div class="ih"><b style="color:' + UCOL[i % UCOL.length] + '">■ ' + esc(tm.name) + '</b><span class="small">' + tm.members.length + ' people · km ' + km(a) + ' to ' + km(b) + '</span>' + (D.units.length > 1 ? '<button class="x" data-delteam="' + i + '" title="Remove ' + esc(tm.name) + '" aria-label="Remove ' + esc(tm.name) + '">×</button>' : '') + '</div><div class="small">' + esc(tm.cdr.rank + ' ' + tm.cdr.name) + ' (commander) · ' + esc(tm.cdr2.rank + ' ' + tm.cdr2.name) + ' (2nd) · ' + tm.vehicles.length + ' vehicles</div><button class="linkbtn" data-showteam="' + u.teamKey + '">' + (op ? 'Hide people ▴' : 'Show all ' + tm.members.length + ' people ▾') + '</button>' + (op ? '<div class="plist">' + tm.members.map((m, j) => '<div class="tiny">' + (j + 1) + '. ' + esc(m.rank + ' ' + m.name) + ' <span class="muted">' + esc(m.role) + '</span></div>').join('') + '</div>' : '') + '<div class="grid3 unitrow"><div><label>Leaves brigade</label><select data-ul="' + i + '"><option value="0" ' + (!u.laterBy ? 'selected' : '') + '>First</option><option value="30" ' + (u.laterBy === 30 ? 'selected' : '') + '>30 min later</option><option value="60" ' + (u.laterBy === 60 ? 'selected' : '') + '>60 min later</option></select></div><div>' + (i < D.units.length - 1 ? '<label>&nbsp;</label><button class="tbtn" style="width:100%" data-split="' + i + '">Set end on map</button>' : '') + '</div><div><label>People</label><input type="number" min="4" max="120" data-tsize="' + u.teamKey + '" value="' + tm.members.length + '"></div></div></div>'; });
      { const free = SIM.teamsOf(D.brigadeId).filter(t => !D.units.some(u => u.teamKey === t.key)); h += free.length ? '<div class="grid2"><select id="addTeamSel">' + free.map(t => '<option value="' + t.key + '">' + esc(t.name) + ' (' + t.members.length + ' people)</option>').join('') + '</select><button class="tbtn primary" id="addTeam">+ Add this team</button></div>' : '<p class="note">All 4 teams of this brigade are in the plan.</p>'; }
      h += '<p class="note">' + D.units.length + ' team' + (D.units.length > 1 ? 's' : '') + ' from ' + esc(SIM.BRIGADES.find(b => b.id === D.brigadeId).name) + '. Adding or removing a team splits the route equally again. Pickets are taken from the team\'s own people.</p>'; }
  } else if (D.step === 4) {
    h += '<h2>5. Pickets</h2><p class="note">Click on the map where each picket will sit. Hover the map to see ground height. A picket is placed by the BD team whose area it watches and reports straight to the brigade; it watches the stretch halfway to the next picket unless you change it.</p>';
    if (!D.route) h += '<div class="warn">Draw the route first (step 2).</div>';
    D.pickets.forEach((pk, i) => { const prev = D.pickets[i - 1], next = D.pickets[i + 1]; const wa = pk.watchA != null ? pk.watchA : (prev ? (prev.s + pk.s) / 2 : Math.max(0, pk.s - 2000)); const wb = pk.watchB != null ? pk.watchB : (next ? (pk.s + next.s) / 2 : Math.min(D.L, pk.s + 2000)); const ui = picketUnit(pk);
      h += '<div class="item"><div class="ih"><b>Picket ' + (i + 1) + '</b><span class="small muted">near km ' + km(pk.s) + ' · ground ' + Math.round(MAPENG.elev(pk.x, pk.y)) + ' m</span><button class="x" data-delpk="' + i + '">×</button></div><div class="grid3"><div><label>People</label><input type="number" min="1" max="20" data-pkn="' + i + '" value="' + pk.strength + '"></div><div><label>Watch from km</label><input type="number" step="0.1" data-pka="' + i + '" value="' + km(wa) + '"></div><div><label>to km</label><input type="number" step="0.1" data-pkb="' + i + '" value="' + km(wb) + '"></div></div><label>Placed by</label><select data-pku="' + i + '">' + D.units.map((u, k) => '<option value="' + k + '" ' + (ui === k ? 'selected' : '') + '>Team ' + u.teamKey + '</option>').join('') + '</select></div>'; });
  } else if (D.step === 5) {
    h += '<h2>6. Convoy</h2><div class="grid2"><div><label>Name</label><input type="text" id="fName" value="' + esc(D.name) + '"></div><div><label>Tracking number</label><input type="text" id="fCode" value="' + esc(D.code) + '"></div></div>'
      + '<div class="grid2"><div><label>Departure time from the brigade</label><input type="time" id="fDep" value="' + hhmm(D.dep) + '"></div><div><label>Load</label><select id="fCargo">' + SIM.CARGO.map(c => '<option ' + (c === D.cargo ? 'selected' : '') + '>' + c + '</option>').join('') + '</select></div></div>'
      + '<label>Short title (what this convoy is)</label><input type="text" id="fTitle" placeholder="e.g. Ration run to the forward post" value="' + esc(D.title) + '"><label>Description</label><textarea id="fBlurb" rows="2" placeholder="What it carries and anything the teams should know">' + esc(D.blurb) + '</textarea>'
      + '<div class="grid2"><div><label>Number of vehicles</label><input type="number" min="3" max="24" id="fN" value="' + D.nVehicles + '"></div><div></div></div>'
      + '<div class="grid2"><div><label>Call sign</label><input type="text" id="fCall" value="' + esc(D.callsign) + '"></div><div><label>Recovery vehicle (tow and repair kit)</label><select id="fRec"><option value="0">None</option>' + Array.from({ length: D.nVehicles }, (_, i) => '<option value="' + (i + 1) + '" ' + (D.recovery === i + 1 ? 'selected' : '') + '>Vehicle ' + (i + 1) + '</option>').join('') + '</select></div></div>'
      + '<label>Vehicle types</label><div class="vtgrid">' + Array.from({ length: D.nVehicles }, (_, k) => { const i = k + 1; const cur = D.vtypes[i] || SIM.defVType(D.nVehicles, i, SIM.cargoTypeOf(D.cargo)); return '<div><span class="tiny muted">Vehicle ' + i + (i === 1 ? ' (1st cdr)' : i === D.nVehicles ? ' (2nd cdr)' : '') + '</span><select data-vt="' + i + '">' + Object.keys(SIM.VSPEC).map(t => '<option ' + (t === cur ? 'selected' : '') + '>' + t + '</option>').join('') + '</select></div>'; }).join('') + '</div>'
      + '<label>Nearest medical help</label><select id="fMed">' + MAPENG.world().bases.map(b => '<option ' + (b.name === D.medical ? 'selected' : '') + '>' + esc(b.name) + '</option>').join('') + '</select>'
      + crewBlock(D)
      + '<p class="note">Each vehicle gets a GPS tracker number automatically. The 1st commander keeps the convoy moving to the next checkpoint; the 2nd commander stays with any damaged vehicle.</p>';
  } else if (D.step === 6) {
    const r = D.rules; const row = (k, l, n) => '<div class="item"><label style="margin-top:0">' + l + '</label><input type="number" min="1" data-rule="' + k + '" value="' + r[k] + '"><div class="tiny muted" style="margin-top:4px">' + n + '</div></div>';
    h += '<h2>7. Reporting and alerts</h2><p class="note">These numbers decide when the brigade and Movement Control screens turn red. They are starting values for discussion [Assumption — set by the client].</p>'
      + row('reportEvery', 'Pickets report every (minutes)', 'Each picket calls the brigade by wireless phone at least this often.')
      + row('missedForAlert', 'Red alert after this many missed reports', 'Before that the picket shows amber “no report”.')
      + row('leadStopMin', '1st commander stopped outside a checkpoint for (minutes)', 'Red alert. The lead vehicle should keep moving until a checkpoint.')
      + row('tailStopMin', '2nd commander stopped while the convoy moves on (minutes)', 'Red alert, unless a damaged vehicle has been reported that he is staying with.')
      + row('otherStopMin', 'Another vehicle stopped while the convoy moves on (minutes)', 'Amber if the 2nd commander is with it, red if not.')
      + row('splitKm', 'Convoy split: distance between 1st and 2nd commander (km)', 'Amber.')
      + row('gpsStaleMin', 'Position not updating for (minutes)', 'Grey status only, never an alarm.')
      + row('approachKm', 'Warn when the convoy is this close to an open problem (km)', 'Red alert.')
      + '<div class="item"><label style="margin-top:0">Reports that cancel the convoy at once</label><div class="tiny muted" style="margin-bottom:6px">If one of these is reported while the convoy is moving, the movement is cancelled and the convoy turns round and goes back to the brigade. Technical vehicle problems never cancel it.</div>' + ['Firing / attack', 'Suspicious object', 'Suspicious people', 'Road blocked', 'Someone hurt', 'Picket not answering', 'Something else'].map(cat => '<label style="font-weight:500;display:flex;gap:8px;align-items:center;margin:4px 0"><input type="checkbox" data-cancel="' + esc(cat) + '" ' + (D.rules.cancelOn.includes(cat) ? 'checked' : '') + '> ' + esc(cat) + '</label>').join('') + '<label style="font-weight:500;display:flex;gap:8px;align-items:center;margin:4px 0;color:var(--ink3)"><input type="checkbox" disabled> Vehicle broken down (technical — never cancels)</label></div>';
  } else {
    const warns = []; if (!D.route) warns.push('There is no route yet.'); if (!D.checkpoints.length) warns.push('No checkpoints. The convoy will run from A to B without a planned halt.'); if (!D.pickets.length) warns.push('No pickets placed.'); if (D.dep < 6 * 60 + 30) warns.push('Departure is very early; the BD teams may not be back at the brigade in time.');
    const B = SIM.BRIGADES.find(b => b.id === D.brigadeId);
    h += '<h2>8. Check and save</h2><div class="summary"><div><span class="small muted">Route</span><b>' + (D.route ? km(D.L) + ' km' : '—') + '</b><span class="tiny muted">' + esc(D.stops[0].name) + ' → ' + (D.stops[1] ? esc(D.stops[D.stops.length - 1].name) : '?') + '</span></div><div><span class="small muted">Departs</span><b>' + hhmm(D.dep) + '</b><span class="tiny muted">' + D.nVehicles + ' vehicles · ' + esc(D.cargo) + '</span></div><div><span class="small muted">BD teams</span><b>' + D.units.length + '</b><span class="tiny muted">' + esc(B.name) + '</span></div><div><span class="small muted">Pickets</span><b>' + D.pickets.length + '</b><span class="tiny muted">' + D.pickets.reduce((a, p) => a + p.strength, 0) + ' people</span></div></div>'
      + warns.map(w => '<div class="warn">' + esc(w) + '</div>').join('') + (D.route ? '<div class="okmsg">Saving adds ' + esc(D.name) + ' to the ' + esc(B.name) + ' dashboard and to Movement Control’s operations overview. Its BD teams, safe points and pickets are managed from the ' + esc(B.name) + ' dashboard.</div>' : '');
  }
  f.innerHTML = h;
  $('#plPrev').disabled = D.step === 0; $('#plNext').textContent = D.step === PSTEPS.length - 1 ? 'Save convoy' : 'Next'; $('#plNext').disabled = D.step === PSTEPS.length - 1 && !D.route;
  $('#plHint').textContent = hint();
  // wiring
  $$('[data-m]', f).forEach(b => b.onclick = () => { D.mode = D.mode === b.dataset.m ? null : b.dataset.m; renderPlan(); });
  $$('[data-delstop]', f).forEach(b => b.onclick = () => { D.stops.splice(+b.dataset.delstop, 1); recalcRoute(); renderPlan(); });
  $$('[data-straight]', f).forEach(b => b.onchange = () => { D.stops[+b.dataset.straight].straight = b.checked; recalcRoute(); renderPlan(); });
  $$('[data-delcp]', f).forEach(b => b.onclick = () => { D.checkpoints.splice(+b.dataset.delcp, 1); renderPlan(); });
  $$('[data-cpname]', f).forEach(b => b.oninput = () => { D.checkpoints[+b.dataset.cpname].name = b.value; });
  $$('[data-cphalt]', f).forEach(b => b.oninput = () => { D.checkpoints[+b.dataset.cphalt].halt = clamp(+b.value || 0, 0, 120); });
  $$('[data-split]', f).forEach(b => b.onclick = () => { D.mode = 'split' + b.dataset.split; renderPlan(); });
  $$('[data-us]', f).forEach(b => b.oninput = () => { D.units[+b.dataset.us].strength = clamp(Math.round(+b.value) || 1, 1, 300); });
  $$('[data-ul]', f).forEach(b => b.onchange = () => { D.units[+b.dataset.ul].laterBy = +b.value; });
  const fb = $('#fBde'); if (fb) fb.onchange = () => { D.brigadeId = fb.value; const B = SIM.BRIGADES.find(b => b.id === fb.value); const bs = SIM.baseByName(B.base); D.stops[0] = { x: bs.x, y: bs.y, name: B.base }; D.medical = B.base; D.units = SIM.TEAM_KEYS.map(k => ({ teamKey: k, toKm: null, laterBy: 0 })); D.c1Id = D.c2Id = null; D.pickets.forEach(pk => pk.unitIdx = null); recalcRoute(); renderPlan(); };
  const nu = $('#fNU'); if (nu) nu.onchange = () => { const n = clamp(Math.round(+nu.value) || 1, 1, 8); while (D.units.length < n) D.units.push({ toKm: null, strength: 30, laterBy: 0 }); D.units.length = n; D.units.forEach(u => { u.toKm = null; }); renderPlan(); };
  $$('[data-delpk]', f).forEach(b => b.onclick = () => { D.pickets.splice(+b.dataset.delpk, 1); renderPlan(); });
  $$('[data-pkn]', f).forEach(b => b.oninput = () => { D.pickets[+b.dataset.pkn].strength = clamp(Math.round(+b.value) || 1, 1, 20); });
  $$('[data-pka]', f).forEach(b => b.onchange = () => { D.pickets[+b.dataset.pka].watchA = clamp(+b.value * 1000, 0, D.L); });
  $$('[data-pkb]', f).forEach(b => b.onchange = () => { D.pickets[+b.dataset.pkb].watchB = clamp(+b.value * 1000, 0, D.L); });
  $$('[data-pku]', f).forEach(b => b.onchange = () => { D.pickets[+b.dataset.pku].unitIdx = +b.value; });
  const bind = (id, fn) => { const e = $('#' + id); if (e) e.oninput = () => fn(e.value); };
  bind('fName', v => D.name = v); { const e = $('#fCrew'); if (e) e.onchange = () => { D.crewKey = e.value; D.c1Id = D.c2Id = null; renderPlan(); }; const z = $('#fCrewN'); if (z) z.onchange = () => { SIM.resizeGroup(SIM.crewsOf(D.brigadeId).find(c => c.key === D.crewKey), +z.value, protectedIds()); renderPlan(); }; const a = $('#fC1'); if (a) a.onchange = () => { D.c1Id = a.value; renderPlan(); }; const b = $('#fC2'); if (b) b.onchange = () => { D.c2Id = b.value; renderPlan(); }; const nv = $('#fN'); if (nv) nv.onchange = () => { D.nVehicles = clamp(Math.round(+nv.value) || 6, 3, 24); renderPlan(); }; $$('[data-vt]', f).forEach(s => s.addEventListener('change', () => renderPlan())); const cg = $('#fCargo'); if (cg) cg.addEventListener('change', () => renderPlan()); $$('[data-tsize]', f).forEach(s => s.onchange = () => { SIM.resizeGroup(SIM.teamsOf(D.brigadeId).find(t => t.key === s.dataset.tsize), +s.value, protectedIds()); renderPlan(); }); } bind('fTitle', v => D.title = v); $$('[data-vt]', f).forEach(s => s.onchange = () => { D.vtypes[+s.dataset.vt] = s.value; }); bind('fBlurb', v => D.blurb = v); bind('fCall', v => D.callsign = v); { const r = $('#fRec'); if (r) r.onchange = () => D.recovery = +r.value; const m = $('#fMed'); if (m) m.onchange = () => D.medical = m.value; } bind('fCode', v => D.code = v);  bind('fN', v => { D.nVehicles = clamp(+v || 6, 3, 24); });
  const dp = $('#fDep'); if (dp) dp.onchange = () => { const [hh, mm] = dp.value.split(':').map(Number); if (!isNaN(hh)) D.dep = hh * 60 + mm; };
  const cg = $('#fCargo'); if (cg) cg.onchange = () => D.cargo = cg.value;
  $$('[data-cancel]', f).forEach(b => b.onchange = () => { const c = b.dataset.cancel; D.rules.cancelOn = D.rules.cancelOn.filter(x => x !== c); if (b.checked) D.rules.cancelOn.push(c); });
  $$('[data-showteam]', f).forEach(b => b.onclick = () => { PL.openTeam = PL.openTeam === b.dataset.showteam ? null : b.dataset.showteam; renderPlan(); });
  const at = $('#addTeam'); if (at) at.onclick = () => { D.units.push({ teamKey: $('#addTeamSel').value, toKm: null, laterBy: 0 }); D.units.forEach(u => { u.toKm = null; }); renderPlan(); };
  $$('[data-delteam]', f).forEach(b => b.onclick = () => { const i = +b.dataset.delteam; D.units.splice(i, 1); D.units.forEach(u => { u.toKm = null; }); D.pickets.forEach(pk => { if (pk.unitIdx != null) pk.unitIdx = pk.unitIdx === i ? null : pk.unitIdx > i ? pk.unitIdx - 1 : pk.unitIdx; }); renderPlan(); });
  $$('[data-rule]', f).forEach(b => b.oninput = () => { D.rules[b.dataset.rule] = Math.max(1, +b.value || SIM.DEFAULT_RULES[b.dataset.rule]); });
}
function stepOk(i) { const D = PL.D; return i === 0 ? true : i === 1 ? !!D.route : i === 2 ? D.checkpoints.length > 0 : i === 3 ? !!D.route : i === 4 ? D.pickets.length > 0 : i === 5 ? !!D.name : i === 6 ? true : false; }
function savePlan() {
  const D = PL.D; if (!D.route) return;
  const id = 'N' + (S.planSeq++);
  fixSplits();
  const P = { id, bdTransport: D.bdTransport || 'column', base: D.base || D.stops[0].name, date: 'Planned today', name: D.name || ('Convoy ' + id), code: D.code, scenario: 'normal', title: D.title.trim() || 'Planned in this session', blurb: D.blurb.trim(), vtypes: D.vtypes, movType: D.movType || 'Routine', qrf: D.qrf !== false, jammers: D.jammers || null, pkt2Id: D.pkt2Id || null, emPriority: D.emPriority || null, brigadeId: D.brigadeId, from: D.stops[0].name, to: D.stops[D.stops.length - 1].name, stops: D.stops.map(s => ({ x: s.x, y: s.y, straight: !!s.straight })), dep: D.dep, cargo: D.cargo, nVehicles: D.nVehicles, crewKey: D.crewKey, c1Id: D.c1Id, c2Id: D.c2Id, callsign: D.callsign, recovery: Math.min(D.recovery, D.nVehicles), medical: D.medical, script: {}, rules: D.rules,
    checkpoints: D.checkpoints.map(c => ({ s: c.s, name: c.name, halt: c.halt })),
    units: D.units.map((u, i) => ({ teamKey: u.teamKey, toKm: i < D.units.length - 1 ? u.toKm : null, laterBy: u.laterBy, routeCat: u.routeCat || null })),
    pickets: D.pickets.map(pk => ({ x: pk.x, y: pk.y, s: pk.s, strength: 1, memberId: pk.memberId || null, watchA: pk.watchA, watchB: pk.watchB, unitIdx: picketUnit(pk) })) };
  SIM.finalisePlan(P); P._createdAt = 0; S.plans.push(P); S.clk[P.id] = { t: SIM.DAY0, playing: false }; S.TL[P.id] = SIM.buildTimeline(P, 0); refreshRoles(); go('#/');
}

/* ===== convoy crews, team sizes, auto-filled commanders (overrides earlier versions) ===== */
function mStr(m) { return m ? m.rank + ' ' + m.name : '—'; }
function peopleCount(P) { const crew = P.crew.members.length; const team = P.units.reduce((a, u) => a + u.team.members.length, 0); return { crew, team, total: crew + team }; }
function crewSeat(P, m) { const n = P.vehicles.length; if (m.id === P.c1Id) return 'Vehicle 1 · 1st commander'; if (m.id === P.c2Id) return 'Vehicle ' + n + ' · 2nd commander';
  for (const v of P.vehicles) { if (v.dId === m.id) return 'Vehicle ' + v.n + ' · driver'; if (v.cId === m.id && v.n !== 1 && v.n !== n) return 'Vehicle ' + v.n + ' · vehicle commander'; if (v.pIds.includes(m.id)) return 'Vehicle ' + v.n; }
  return 'Not in a vehicle'; }
function memberWhere(P, m, now) { if (P.crew.members.includes(m)) return crewSeat(P, m); const pkid = P.pickedOn && P.pickedOn[m.id]; if (pkid) { const k = stepOf(P.id, pkid, now); const pk = P.pickets.find(x => x.id === pkid); return k >= 5 ? 'Back from ' + pk.name : k >= 2 ? 'On ' + pk.name : 'With the team (for ' + pk.name + ')'; } return 'With the team'; }
// people who must not be removed when a group shrinks: commanders and anyone on a picket in any convoy
function protectedIds() { const k = {}; for (const Q of S.plans) { Object.assign(k, Q.pickedOn || {}); k[Q.c1Id] = 1; k[Q.c2Id] = 1; } return k; }
// after a brigade change, every convoy of that brigade is re-checked and its timeline rebuilt, so all screens agree
function refreshBrigade(bid) { for (const Q of S.plans) if (Q.brigade.id === bid) { if (!Q.crew.members.some(m => m.id === Q.c1Id)) Q.c1Id = Q.crew.cdr.id; if (!Q.crew.members.some(m => m.id === Q.c2Id)) Q.c2Id = Q.crew.cdr2.id; SIM.reassignCrew(Q); S.TL[Q.id] = SIM.buildTimeline(Q, 0, S.release[Q.id], S.cancel[Q.id]); } HOME.built = false; }
function rolesChips(g) { const r = {}; for (const m of g.members) r[m.role] = (r[m.role] || 0) + 1; return '<div class="chips">' + Object.entries(r).map(([k, n]) => '<span class="pill grey">' + n + ' ' + esc(k) + '</span>').join('') + '</div>'; }

function peopleHTML(P, now) {
  const pc = peopleCount(P); const teamVeh = P.units.reduce((a, u) => a + u.team.vehicles.length, 0);
  const types = {}; for (const v of P.vehicles) types[v.type] = (types[v.type] || 0) + 1; for (const u of P.units) for (const v of u.team.vehicles) types[v.type] = (types[v.type] || 0) + 1;
  let h = '<div class="tiles4"><div><span>In the convoy</span><b class="num">' + pc.crew + '</b><i>' + esc(P.crew.name) + '</i></div><div><span>In BD teams</span><b class="num">' + pc.team + '</b><i>' + P.units.length + ' teams</i></div><div><span>Vehicles</span><b class="num">' + (P.vehicles.length + teamVeh) + '</b><i>' + P.vehicles.length + ' convoy · ' + teamVeh + ' teams</i></div><div><span>Pickets</span><b class="num">' + P.pickets.length + '</b><i>' + P.pickets.reduce((a, k) => a + k.members.length, 0) + ' people</i></div></div>';
  h += '<div class="sec-title">Vehicles by type</div><div class="chips">' + Object.entries(types).map(([t, n]) => '<span class="pill grey">' + n + ' × ' + esc(t) + '</span>').join('') + '</div>';
  // convoy crew
  const openC = S.openTeam === 'crew';
  h += '<div class="sec-title">People in the convoy</div><ul class="list"><li class="' + (openC ? 'open' : '') + '"><div class="lhead" data-team="crew"><b style="color:var(--blue)">■</b><div class="grow"><b>' + esc(P.crew.name) + '</b> <span class="small muted">' + P.crew.members.length + ' people in ' + P.vehicles.length + ' vehicles</span><div class="small">' + esc(P.cmd1) + ' (1st commander, vehicle 1) · ' + esc(P.cmd2) + ' (2nd commander, vehicle ' + P.vehicles.length + ')</div></div><span class="faint">' + (openC ? '▴' : '▾') + '</span></div>';
  if (openC) h += '<div class="lbody" style="display:block">' + rolesChips(P.crew) + P.vehicles.map(v => { const ids = [v.dId].concat(v.n === 1 ? [P.c1Id] : v.n === P.vehicles.length ? [P.c2Id] : [v.cId]).concat(v.pIds).filter(Boolean); return '<div class="vbox"><div class="vhead"><b>Vehicle ' + v.n + '</b> · ' + esc(v.type) + ' <span class="tiny muted">' + v.reg + '</span>' + (v.role ? ' <span class="pill blue">' + v.role + '</span>' : '') + '<span class="small muted" style="margin-left:auto">' + ids.length + ' people</span></div>' + ids.map(id => { const m = P.crew.members.find(x => x.id === id); return m ? '<div class="small vp"><span>' + esc(mStr(m)) + '</span><span class="muted">' + (id === v.dId ? 'Driver' : (id === v.cId || id === P.c1Id || id === P.c2Id) ? (v.role || 'Vehicle commander') : esc(m.role)) + '</span></div>' : ''; }).join('') + '</div>'; }).join('') + '</div>';
  h += '</li></ul>';
  h += '<div class="sec-title">BD teams (tap a team to see everyone)</div><ul class="list">';
  for (const u of P.units) { const t = u.team; const open = S.openTeam === u.id;
    h += '<li class="' + (open ? 'open' : '') + '"><div class="lhead" data-team="' + u.id + '"><b style="color:' + UCOL[P.units.indexOf(u) % UCOL.length] + '">■</b><div class="grow"><b>' + esc(t.name) + '</b> <span class="small muted">' + t.members.length + ' people · area km ' + km(u.a) + '–' + km(u.b) + '</span><div class="small">' + esc(mStr(t.cdr)) + ' (commander) · ' + esc(mStr(t.cdr2)) + ' (2nd)</div></div><span class="faint">' + (open ? '▴' : '▾') + '</span></div>';
    if (open) h += '<div class="lbody" style="display:block">' + rolesChips(t) + '<div class="sec-title">Vehicles</div><table class="t">' + t.vehicles.map(v => '<tr><td class="small">' + esc(v.type) + '</td><td class="small">' + v.reg + '</td><td class="small">Driver ' + esc(mStr(v.driver)) + '</td></tr>').join('') + '</table><div class="sec-title">People (' + t.members.length + ')</div><table class="t"><tr><th>#</th><th>Name</th><th>Role</th><th>Where</th></tr>' + t.members.map((m, i) => '<tr><td>' + (i + 1) + '</td><td class="small">' + esc(mStr(m)) + '</td><td class="small">' + esc(m.role) + '</td><td class="small">' + esc(memberWhere(P, m, now)) + '</td></tr>').join('') + '</table></div>';
    h += '</li>'; }
  h += '</ul><div class="sec-title">Pickets</div><table class="t"><tr><th>Picket</th><th>Team</th><th>People</th></tr>' + P.pickets.map(k => '<tr><td class="small"><b>' + k.name + '</b><div class="tiny muted">km ' + km(k.s) + '</div></td><td class="small">' + esc((P.units.find(u => u.id === k.unit) || {}).name) + '</td><td class="small">' + k.members.map(m => esc(mStr(m))).join(', ') + '</td></tr>').join('') + '</table>';
  return h;
}

/* ---------- brigade Update tab ---------- */
function memberOpts(g, sel, filt) { return g.members.filter(filt || (() => true)).map(m => '<option value="' + m.id + '" ' + (m.id === sel ? 'selected' : '') + '>' + esc(mStr(m)) + ' — ' + esc(m.role) + '</option>').join(''); }
function groupEditor(g, key, note) {
  const prot = protectedIds(); const open = S.openTeam === 'ed:' + key;
  let h = '<div class="box"><div class="lhead edhead" data-team="ed:' + key + '"><h2 style="margin:0">' + esc(g.name) + ' · ' + g.members.length + ' people</h2><span class="faint">' + (open ? 'Hide ▴' : 'Edit people ▾') + '</span></div>';
  h += '<div class="grid2" style="margin-top:8px"><div><label>Number of people</label><input type="number" min="4" max="120" data-size="' + key + '" value="' + g.members.length + '"></div><div class="small muted" style="align-self:end;padding-bottom:6px">' + note + '</div></div>';
  if (open) {
    h += '<table class="t edt" style="margin-top:8px"><tr><th>#</th><th>Rank</th><th>Name</th><th>Role</th><th></th></tr>' + g.members.map((m, i) => { const lock = i < 2 || prot[m.id]; return '<tr><td>' + (i + 1) + '</td><td class="small">' + esc(m.rank) + '</td><td><input type="text" data-mem="' + key + ':' + m.id + '" value="' + esc(m.name) + '"></td><td class="small">' + esc(m.role) + '</td><td>' + (lock ? '' : '<button class="x" data-rm="' + key + ':' + m.id + '" title="Remove" aria-label="Remove ' + esc(m.name) + '">×</button>') + '</td></tr>'; }).join('') + '</table>';
    h += '<div class="grid3" style="margin-top:8px"><select id="nr-' + key + '">' + ['Sep.', 'L/Nk.', 'Nk.', 'Hav.', 'Lt.', 'Capt.'].map(r => '<option>' + r + '</option>').join('') + '</select><input type="text" id="nn-' + key + '" placeholder="Name"><select id="nl-' + key + '">' + ['Escort', 'Driver', 'Vehicle commander', 'Mine clearance', 'BD operator', 'Medic', 'Signaller'].map(r => '<option>' + r + '</option>').join('') + '</select></div><button class="tbtn" style="margin-top:8px" data-add="' + key + '">+ Add person to ' + esc(g.name) + '</button>';
  }
  return h + '</div>';
}
function editHTML(P, now, c) {
  const dis = c.departed ? ' disabled' : ''; const n = P.vehicles.length;
  let h = '<p class="small muted" style="margin-top:0">Changes are saved at once and show on every screen: Movement Control, BD teams, pickets and the convoy. Teams and crews belong to the brigade, so a change shows on every convoy that uses them.</p>';
  h += '<div class="box"><h2>Convoy</h2><div class="pform" style="padding:0"><label>Name</label><input type="text" data-ed="name" value="' + esc(P.name) + '"><label>Short title</label><input type="text" data-ed="title" value="' + esc(P.title || '') + '"><label>Description</label><textarea data-ed="blurb" rows="3">' + esc(P.blurb || '') + '</textarea>'
    + '<div class="grid2"><div><label>Planned departure</label><input type="time" data-ed="dep" value="' + hhmm(P.dep) + '"' + dis + '></div><div><label>Speed limit (km/h)</label><input type="number" min="20" max="90" data-ed="speedLimit" value="' + (P.rules.speedLimit || 50) + '"></div></div>'
    + '<label>Convoy crew</label><select data-crew' + dis + '>' + SIM.crewsOf(P.brigade.id).map(cr => '<option value="' + cr.key + '" ' + (cr.key === P.crewKey ? 'selected' : '') + '>' + esc(cr.name) + ' (' + cr.members.length + ' people)</option>').join('') + '</select>'
    + '<div class="grid2"><div><label>1st commander (vehicle 1)</label><select data-c1>' + memberOpts(P.crew, P.c1Id, m => m.id !== P.c2Id) + '</select></div><div><label>2nd commander (vehicle ' + n + ')</label><select data-c2>' + memberOpts(P.crew, P.c2Id, m => m.id !== P.c1Id) + '</select></div></div>'
    + (c.departed ? '<p class="note">The convoy has left, so departure time and crew can no longer change.</p>' : '') + '</div></div>';
  h += '<div class="box"><h2>Convoy vehicles</h2><p class="small muted" style="margin:0 0 6px">Drivers and vehicle commanders are filled in from ' + esc(P.crew.name) + '. Change any of them here.</p><table class="t edt"><tr><th>#</th><th>Type</th><th>Driver</th><th>Commander</th></tr>' + P.vehicles.map((v, i) => '<tr><td>' + v.n + '</td><td><select data-veh-type="' + i + '"' + dis + '>' + Object.keys(SIM.VSPEC).map(t => '<option ' + (t === v.type ? 'selected' : '') + '>' + t + '</option>').join('') + '</select></td><td><select data-veh-driver="' + i + '"><option value="">(none)</option>' + memberOpts(P.crew, v.dId, m => m.id !== P.c1Id && m.id !== P.c2Id) + '</select></td><td>' + (i === 0 || i === n - 1 ? '<span class="small">' + esc(i === 0 ? P.cmd1 : P.cmd2) + '</span>' : '<select data-veh-cdr="' + i + '"><option value="">(none)</option>' + memberOpts(P.crew, v.cId, m => m.id !== P.c1Id && m.id !== P.c2Id) + '</select>') + '</td></tr>').join('') + '</table></div>';
  h += groupEditor(P.crew, 'crew', 'Everyone is put in a vehicle automatically.');
  for (const u of P.units) h += groupEditor(u.team, u.id, 'Pickets are taken from these people.');
  return h;
}
function wireEdit(P) {
  const pid = P.id; const bid = P.brigade.id;
  const grp = key => key === 'crew' ? P.crew : P.units.find(u => u.id === key).team;
  const saved = what => { refreshBrigade(bid); liveEvent(pid, P.brigade.name, 'Updated by the brigade: ' + what, { kind: 'edit', toast: false }); showToast('✓ Saved. Every screen now shows: ' + esc(what)); refreshRoles(); render(true); };
  const pane = '#cvPane ';
  $$(pane + '[data-ed]').forEach(el => el.onchange = () => { const k = el.dataset.ed; const v = el.value.trim();
    if (k === 'dep') { const [hh, mm] = v.split(':').map(Number); if (isNaN(hh)) return; P.dep = hh * 60 + mm; return saved('planned departure ' + v); }
    if (k === 'speedLimit') { P.rules.speedLimit = clamp(+v || 50, 20, 90); P._sopSpeed = false; return saved('speed limit ' + P.rules.speedLimit + ' km/h'); }
    P[k] = v; saved(k === 'blurb' ? 'description' : k + ' "' + v + '"'); });
  const cr = $(pane + '[data-crew]'); if (cr) cr.onchange = () => { P.crewKey = cr.value; P.crew = SIM.crewsOf(bid).find(x => x.key === cr.value); P.c1Id = P.crew.cdr.id; P.c2Id = P.crew.cdr2.id; saved(P.crew.name + ' now crews the convoy; commanders filled in: ' + P.cmd1 + ' and ' + P.cmd2); };
  const c1 = $(pane + '[data-c1]'); if (c1) c1.onchange = () => { P.c1Id = c1.value; saved('1st commander ' + P.cmd1); };
  const c2 = $(pane + '[data-c2]'); if (c2) c2.onchange = () => { P.c2Id = c2.value; saved('2nd commander ' + P.cmd2); };
  $$(pane + '[data-veh-type]').forEach(el => el.onchange = () => { const v = P.vehicles[+el.dataset.vehType]; v.type = el.value; const sp = SIM.VSPEC[v.type]; v.tankL = sp[0]; v.l100 = sp[1]; saved('vehicle ' + v.n + ' is now a ' + v.type); });
  // a manual pick swaps the two people, so nobody holds two seats
  const swapSeat = (v, field, id) => { if (id) for (const w of P.vehicles) { if (w.dId === id) w.dId = v[field]; if (w.cId === id) w.cId = v[field]; const j = w.pIds.indexOf(id); if (j >= 0) { w.pIds.splice(j, 1); if (v[field]) w.pIds.push(v[field]); } } v[field] = id || null; };
  $$(pane + '[data-veh-driver]').forEach(el => el.onchange = () => { const v = P.vehicles[+el.dataset.vehDriver]; swapSeat(v, 'dId', el.value); for (const Q of S.plans) if (Q.brigade.id === bid) S.TL[Q.id] = SIM.buildTimeline(Q, 0, S.release[Q.id], S.cancel[Q.id]); liveEvent(pid, P.brigade.name, 'Updated by the brigade: vehicle ' + v.n + ' driver ' + v.driver, { kind: 'edit', toast: false }); showToast('✓ Saved. Vehicle ' + v.n + ' driver: ' + esc(v.driver)); render(true); });
  $$(pane + '[data-veh-cdr]').forEach(el => el.onchange = () => { const v = P.vehicles[+el.dataset.vehCdr]; swapSeat(v, 'cId', el.value); liveEvent(pid, P.brigade.name, 'Updated by the brigade: vehicle ' + v.n + ' commander ' + v.vcdr, { kind: 'edit', toast: false }); showToast('✓ Saved. Vehicle ' + v.n + ' commander: ' + esc(v.vcdr)); render(true); });
  $$(pane + '[data-size]').forEach(el => el.onchange = () => { const g = grp(el.dataset.size); const want = +el.value; const got = SIM.resizeGroup(g, want, protectedIds()); saved(g.name + ' is now ' + got + ' people' + (got !== Math.round(want) ? ' (people on pickets and commanders cannot be removed)' : '')); });
  $$(pane + '[data-mem]').forEach(el => el.onchange = () => { const [key, mid] = el.dataset.mem.split(':'); const g = grp(key); const m = g.members.find(x => x.id === mid); if (!m) return; const old = m.name; m.name = el.value.trim() || old; saved(g.name + ': ' + m.rank + ' ' + old + ' → ' + m.name); });
  $$(pane + '[data-rm]').forEach(el => el.onclick = () => { const [key, mid] = el.dataset.rm.split(':'); const g = grp(key); const i = g.members.findIndex(m => m.id === mid); if (i < 0) return; const m = g.members[i]; g.members.splice(i, 1); saved(g.name + ': removed ' + mStr(m) + ' (' + g.members.length + ' people now)'); });
  $$(pane + '[data-add]').forEach(el => el.onclick = () => { const key = el.dataset.add; const g = grp(key); const inp = $('#nn-' + key); const name = inp.value.trim(); if (!name) { inp.focus(); return; } const m = { id: 'M' + Date.now() + Math.floor(Math.random() * 1000), rank: $('#nr-' + key).value, name, role: $('#nl-' + key).value }; g.members.push(m); saved(g.name + ': added ' + mStr(m) + ' (' + g.members.length + ' people now)'); });
}
/* ---------- header, router, clock ---------- */
function refreshRoles() {
  const sel = $('#role'); const cur = sel.value; let h = '<option value="sec">Movement Control (surveillance room)</option>';
  for (const P of S.plans) { h += '<optgroup label="' + esc(P.name + ' · ' + P.brigade.name) + '"><option value="bde:' + P.id + '">' + esc(P.brigade.name) + ' dashboard — ' + esc(P.name) + '</option>'; for (const u of P.units) h += '<option value="unit:' + P.id + ':' + u.id + '">' + esc(u.name) + ' of ' + esc(P.brigade.name) + '</option>'; for (const pk of P.pickets) h += '<option value="pk:' + P.id + ':' + pk.id + '">' + esc(pk.name) + ' (' + esc(P.name) + ')</option>'; h += '<option value="cmd:' + P.id + '">' + esc(P.name) + ' — convoy commanders</option>'; h += '</optgroup>'; }
  sel.innerHTML = h; sel.value = cur && [...sel.options].some(o => o.value === cur) ? cur : 'sec';
}
function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
function route() {
  const h = location.hash || '#/'; const parts = h.slice(2).split('/');
  $$('.page').forEach(p => p.classList.remove('on')); document.body.classList.remove('mv-lock');
  if (parts[0] === 'convoy' && plan(parts[1])) { S.page = 'convoy'; if (CV.id !== parts[1] || CV.level !== 'sec' || !$('#convoy .cpage')) { S.openPk = null; buildConvoy(parts[1], 'sec'); } $('#convoy').classList.add('on'); $('#role').value = 'sec'; }
  else if (parts[0] === 'brigade' && plan(parts[1])) { S.page = 'brigade'; if (CV.id !== parts[1] || CV.level !== 'bde' || !$('#brigade .cpage')) { S.openPk = null; $('#convoy').innerHTML = ''; buildConvoy(parts[1], 'bde'); } $('#brigade').classList.add('on'); $('#role').value = 'bde:' + parts[1]; }
  else if (parts[0] === 'picket' && plan(parts[1])) { S.page = 'picket'; if (PKV.key !== parts[1] + '/' + parts[2] || !$('#picket .prpage')) buildPicket(parts[1], parts[2]); $('#picket').classList.add('on'); $('#role').value = 'pk:' + parts[1] + ':' + parts[2]; }
  else if (parts[0] === 'cmd' && plan(parts[1])) { S.page = 'cmd'; if (CM.key !== parts[1] || !$('#cmd .prpage')) buildCmd(parts[1]); $('#cmd').classList.add('on'); $('#role').value = 'cmd:' + parts[1]; }
  else if (parts[0] === 'plan') { S.page = 'plan'; buildPlan(); $('#plan').classList.add('on'); $('#role').value = 'sec'; }
  else if (parts[0] === 'unit' && plan(parts[1])) { S.page = 'unit'; if (UV.key !== parts[1] + '/' + parts[2] || !$('#unit .prpage')) buildUnit(parts[1], parts[2]); $('#unit').classList.add('on'); $('#role').value = 'unit:' + parts[1] + ':' + parts[2]; }
  else { S.page = 'home'; $('#home').classList.add('on'); $('#role').value = 'sec'; }
  if (S.page === 'convoy') $('#brigade').innerHTML = '';
  render(true); window.scrollTo(0, 0);
}
// The clock controls in the header act on the convoy being viewed; on the dashboard they act on all convoys.
function ctxPlan() { return S.page === 'convoy' || S.page === 'brigade' ? CV.id : S.page === 'unit' ? UV.pid : S.page === 'cmd' ? CM.pid : S.page === 'picket' ? PKV.pid : null; }
function ctxLevel() { return S.page === 'brigade' ? 'bde' : 'sec'; }
function ctxPlans() { const id = ctxPlan(); return id ? [id] : S.plans.map(p => p.id); }
function syncButtons() { const ids = ctxPlans(); const one = ids.length === 1 && ctxPlan(); const playing = ids.some(id => clk(id).playing);
  $('#btnPlay').innerHTML = (playing ? IC.pause + ' Pause' : IC.play + ' Play') + (one ? '' : ' all'); $('#btnStop').innerHTML = IC.stop + ' Stop' + (one ? '' : ' all');
  const id = ctxPlan(); $('#clockT').textContent = id ? hhmm(tOf(id)) : ''; $('#clockT').style.display = id ? '' : 'none'; $('#clockL').textContent = id ? plan(id).name + ' clock' : ''; }
function togglePlay() { const ids = ctxPlans(); const any = ids.some(id => clk(id).playing); for (const id of ids) { const k = clk(id); k.playing = !any && k.t < SIM.DAY1; } render(true); }
function stopSim() {
  for (const id of ctxPlans()) { const k = clk(id); k.playing = false; k.t = SIM.DAY0; resetPlanLive(id); delete S.release[id]; delete S.cancel[id]; const P = plan(id); S.TL[id] = SIM.buildTimeline(P, 0); }
  render(true);
}
let lastRender = 0, lastMin = -1;
function render(force) {
  liveRules(); syncButtons();
  const lvl = ctxLevel(); const pool = S.page === 'brigade' ? [plan(CV.id)] : S.plans;
  const total = pool.reduce((a, P) => a + unackedRed(P.id, tOf(P.id), lvl).length, 0);
  const field = ['unit', 'cmd', 'picket'].includes(S.page);
  const chip = $('#alertChip'); chip.classList.toggle('on', total > 0 && !field); chip.innerHTML = total + ' alert' + (total > 1 ? 's' : '') + ' to acknowledge';
  // the whole screen blinks: on any Movement Control page for any convoy, on the brigade dashboard for its own convoy
  const cur = field ? 0 : total; document.body.classList.toggle('alarm-edge', cur > 0);
  if (S.page === 'home') renderHome(); else if (S.page === 'convoy' || S.page === 'brigade') renderConvoy(force); else if (S.page === 'unit') renderUnit(force); else if (S.page === 'cmd') renderCmd(force); else if (S.page === 'picket') renderPicket(force);
}
function loop(ts) {
  const dt = Math.min(0.25, (ts - (loop.last || ts)) / 1000); loop.last = ts;
  let sig = 0; for (const P of S.plans) { const k = clk(P.id); if (k.playing) { k.t = Math.min(SIM.DAY1, k.t + dt * RATE); if (k.t >= SIM.DAY1) k.playing = false; } sig += Math.floor(k.t * 4) * (P.id.length + 7); }
  if (sig !== lastMin || ts - lastRender > 500) { lastMin = sig; lastRender = ts; render(false); }
  for (const v of Object.values(HOME.views)) v.dirtyO = true;
  requestAnimationFrame(loop);
}
function boot() {
  MAPENG.init(WORLD);
  S.plans = SIM.scenarioPlans(); for (const P of S.plans) { S.TL[P.id] = SIM.buildTimeline(P, 0); clk(P.id); }
  refreshRoles();
  $('#role').onchange = e => { const v = e.target.value; if (v === 'sec') go('#/'); else if (v.startsWith('bde:')) go('#/brigade/' + v.slice(4)); else if (v.startsWith('cmd:')) go('#/cmd/' + v.slice(4)); else if (v.startsWith('pk:')) { const [, pid, pk] = v.split(':'); go('#/picket/' + pid + '/' + pk); } else { const [, pid, uid] = v.split(':'); go('#/unit/' + pid + '/' + uid); } };
  $('#btnPlay').onclick = togglePlay; $('#btnStop').onclick = stopSim;
  $('#alertChip').onclick = () => { if (S.page === 'brigade') { const el = $('#cvAlerts .unack'); if (el) el.scrollIntoView({ block: 'nearest' }); return; } const P = S.plans.find(p => unackedRed(p.id, tOf(p.id), 'sec').length); if (P) go('#/convoy/' + P.id); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#modal').classList.remove('on'); $$('.mv-fullscreen').forEach(m => { m.classList.remove('mv-fullscreen'); document.body.classList.remove('mv-lock'); }); } });
  window.addEventListener('hashchange', route);
  { const top = $('#top'); const setH = () => document.documentElement.style.setProperty('--toph', top.offsetHeight + 'px'); new ResizeObserver(setH).observe(top); setH(); }
  MAPENG.start(); route(); requestAnimationFrame(loop);
  $('#loading').remove();
}
setTimeout(() => boot(), 30);
