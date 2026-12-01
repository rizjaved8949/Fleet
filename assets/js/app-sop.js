// Movement SOP layer: the brigade movement SOP (movement types, QRF, jammer cover, seating, convoy commander by size,
// BD party categories, SOP times, movement sanction) applied to the planner, the convoy screens and the dashboards.
// Loaded after app-ui.js; wraps its functions the same way app-ui wraps app-base.

/* ---------- helpers ---------- */
const PKN = ['', 'manpower', 'soft-skin', 'civil HMTs'];
const SOP_CAT_COL = { 'A': '#b3261e', 'B+': '#c26401', 'B': '#1a4fa0', 'C': '#3b7a3b' };
function catPill(cat) { return cat ? '<span class="catpill" style="--cc:' + (SOP_CAT_COL[cat] || '#5f6368') + '" title="BD party category ' + esc(cat) + ': ' + esc(SIM.BD_CATS[cat].zone) + '">Cat ' + esc(cat) + '</span>' : ''; }
const hm = m => SIM.hhmm(m);
const toMin = v => { const [h, m] = String(v || '').split(':').map(Number); return isNaN(h) ? null : h * 60 + (m || 0); };
const rankOf = m => (m && SIM.RANKS[m.rank]) || 0;
const MOV_NOTE = {
  Routine: 'Routine movement within the SOP.',
  WRD: 'WRD convoy: ambulance with the convoy, MP cover, heavy pickets and curfew on the route, speed 50 km/h.',
  Rearward: 'Rearward movement: one day a week, kept apart from WRDs; plan approved a day before.',
  Emergency: 'Emergency movement: MRAP with QRF (or a heavy QRF of 4 S/D Cabins incl. 2 WB-300), commanded by an officer.' };
const EM_PRI = ['Operational casualty', 'Medical evacuation', 'Death of a blood relative'];

// everything the checks need, from a draft (planner) or a saved plan
function sopFacts(X, isDraft) {
  const n = isDraft ? X.nVehicles : X.vehicles.length; const movType = X.movType || 'Routine';
  const pk = SIM.packetsOf(n, movType);
  const types = isDraft ? Array.from({ length: n }, (_, k) => X.vtypes[k + 1] || SIM.defVType(n, k + 1, SIM.cargoTypeOf(X.cargo), movType)) : X.vehicles.map(v => v.type);
  const jam = isDraft ? (X.jammers || SIM.defJammers(n, pk)) : Object.fromEntries(X.vehicles.filter(v => v.jammer).map(v => [v.n, v.jammer]));
  const bid = X.brigadeId || X.brigade.id;
  const crews = SIM.crewsOf(bid); const crew = isDraft ? (crews.find(c => c.key === X.crewKey) || crews[0]) : X.crew;
  const seats = SIM.assignCrew(crew, n, types, X.c1Id, X.c2Id, jam);
  const aboard = seats.map(s => (s.dId ? 1 : 0) + (s.cId ? 1 : 0) + s.pIds.length);
  const seated = new Set(seats.flatMap(s => [s.dId, s.cId].concat(s.pIds)).filter(Boolean));
  const c1 = crew.members.find(m => m.id === X.c1Id) || crew.cdr; const pkt2 = X.pkt2Id && crew.members.find(m => m.id === X.pkt2Id); const pkt3 = X.pkt3Id && crew.members.find(m => m.id === X.pkt3Id);
  const rules = X.rules || SIM.DEFAULT_RULES; const halts = (X.checkpoints || []).reduce((a, c) => a + (c.halt || 0), 0);
  let estClose = null; if (isDraft) { if (X.route) { const cap = movType === 'WRD' ? 50 : types.some(t => SIM.HEAVY.includes(t)) ? 40 : 50; const drive = SIM.travelMin(X.route) * Math.max(1, 45 / cap) * 0.95; estClose = X.dep + drive + halts; } }
  else { const T = TLof(X.id); estClose = T ? (T.cancel ? T.cancel.back : T.arrived) : null; }
  // free seats for a leave party: EAP seats not taken by the crew
  const freeSeats = seats.reduce((a, s, i) => a + (SIM.SOFT_SKIN.includes(types[i]) || types[i] === 'Ambulance' ? 0 : Math.max(0, s.cap - aboard[i])), 0);
  // other movements in the same week (saved plans and requests waiting for sanction), for the weekly rules
  const others = S.plans.filter(P => P !== X && P.id !== X.id).map(P => ({ bid: P.brigade.id, mov: P.movType, date: P.date, name: P.name }))
    .concat(S.sanQ.filter(q => q.status === 'pending' && q.D !== X).map(q => ({ bid: q.bid, mov: q.D.movType, date: q.D.date, name: q.name })));
  return { n, types, jam, pk, aboard, cap: seats.map(s => s.cap), left: crew.members.length - seated.size, crew, c1, pkt2, pkt3, movType, qrf: X.qrf !== false, dep: X.dep, rules, estClose,
    extent: isDraft ? (X.extent || 'intra') : (X.sanction ? X.sanction.extent : 'intra'), emPriority: X.emPriority, isDraft, bid, date: X.date, lmgV: X.lmgV || 1, pre: X.pre || {}, police: X.police !== false, leaveN: +X.leaveN || 0, freeSeats, others, c2Id: X.c2Id };
}
// the SOP checks: 'block' stops the plan being saved, 'warn' is shown in amber, 'ok' in green
function sopChecks(F) {
  const out = []; const add = (lvl, text) => out.push({ lvl, text });
  const nJ = Object.values(F.jam).filter(Boolean).length, nMP = Object.values(F.jam).filter(j => j === 'MP-300').length, needJ = Math.ceil(F.n / 3);
  add(F.n >= 3 ? 'ok' : 'block', F.n >= 3 ? F.n + ' vehicles (no single-vehicle moves; minimum 3).' : 'At least 3 vehicles are needed. No single-vehicle moves.');
  add(F.qrf ? 'ok' : 'block', F.qrf ? 'QRF detailed: 3 × S/D Cabin moving with the convoy.' : 'No movement without a QRF (3 × S/D Cabin).');
  if (!(F.pk[0] && F.pk[0].kind)) add(nJ >= needJ ? 'ok' : 'block', nJ >= needJ ? 'Jammer cover: ' + nJ + ' jammer vehicle' + (nJ > 1 ? 's' : '') + ' for ' + F.n + ' vehicles (1 in every 3).' : 'Jammer cover: ' + nJ + ' jammer vehicle' + (nJ === 1 ? '' : 's') + '. The SOP needs ' + needJ + ' (1 in every 3 vehicles).');
  if (nMP > 1) add('block', 'Only WB-300 jammers are allowed. An MP-300 may be used for one vehicle only (' + nMP + ' fitted).');
  const over = F.aboard.map((a, i) => a > F.cap[i] ? i + 1 : 0).filter(Boolean);
  add(over.length ? 'warn' : 'ok', over.length ? 'Overloaded: vehicle ' + over.join(', ') + ' (more people than seats).' : 'Seating within limits. Troops ride only in EAP vehicles; soft-skin vehicles carry driver and co-driver only.');
  if (F.left > 0) add('warn', F.left + ' crew member' + (F.left > 1 ? 's have' : ' has') + ' no seat and will stay at the base. Add a TCV or an S/D Cabin, or reduce the crew.');
  const need = SIM.cmdNeed(F.n); const r = rankOf(F.c1);
  add(r >= need.min ? 'ok' : 'warn', 'Convoy commander for ' + F.n + ' vehicles must be ' + need.text + '. Detailed: ' + F.c1.rank + ' ' + F.c1.name + (r >= need.min ? '.' : ' — rank too junior.'));
  add(F.lmgV >= 1 && F.lmgV <= F.n ? 'ok' : 'block', F.lmgV >= 1 && F.lmgV <= F.n ? 'LMG vehicle: vehicle ' + F.lmgV + ' (part of the minimum 3).' : 'An LMG vehicle is part of the minimum 3 vehicles. Choose one.');
  if (F.pk[0] && F.pk[0].kind) {
    const w = SIM.wrdLayout(F.n); const okSize = w.n1 >= 2;
    add(okSize ? 'ok' : 'block', okSize ? F.movType + ' convoy in 3 packets: 1 manpower (vehicles ' + F.pk[0].a + '–' + F.pk[0].b + '), 2 soft-skin (' + F.pk[1].a + '–' + F.pk[1].b + '), 3 civil HMTs (' + F.pk[2].a + '–' + F.pk[2].b + ').' : F.movType + ' convoys move in 3 packets (manpower, soft-skin, civil HMTs): at least 7 vehicles are needed.');
    if (okSize) { const p1 = F.pk[0], p2 = F.pk[1], p3 = F.pk[2];
      const unc = []; for (let i = p1.a; i <= p1.b; i++) if (!F.jam[i] && !(i > p1.a && F.jam[i - 1]) && !(i < p1.b && F.jam[i + 1])) unc.push(i);
      add(unc.length ? 'block' : 'ok', unc.length ? 'Packet 1 (manpower) must be fully under jammer cover: vehicle ' + unc.join(', ') + ' is outside every jammer bubble.' : 'Packet 1 (manpower): every vehicle under jammer cover.');
      add(F.jam[p2.a] && F.jam[p2.b] ? 'ok' : 'block', F.jam[p2.a] && F.jam[p2.b] ? 'Packet 2 (soft-skin): jammer vehicles at its head and tail.' : 'Packet 2 (soft-skin) needs a jammer vehicle at its head (vehicle ' + p2.a + ') and tail (vehicle ' + p2.b + ').');
      const notH = []; for (let i = p3.a; i < p3.b; i++) if (F.types[i - 1] !== 'HMT (civil)') notH.push(i);
      add(notH.length ? 'warn' : 'ok', notH.length ? 'Packet 3 is for civil HMTs (no military marking or troops); vehicle ' + notH.join(', ') + ' is not an HMT.' : 'Packet 3: civil HMTs, no jammer cover, moving after BD; closed by the 2nd commander.');
      const bad = !F.pkt2 || F.pkt2.id === F.c1.id || F.pkt2.id === F.c2Id || rankOf(F.pkt2) < 1;
      add(bad ? 'block' : 'ok', bad ? 'Packet 2 needs its own packet commander (an officer or JCO).' : 'Packet commanders: packet 1 ' + F.c1.rank + ' ' + F.c1.name + ', packet 2 ' + F.pkt2.rank + ' ' + F.pkt2.name + ', packet 3 the 2nd commander.'); }
  } else if (F.pk.length > 1) {
    const short = F.pk.filter(p => { let c = 0; for (let i = p.a; i <= p.b; i++) if (F.jam[i]) c++; return c < Math.ceil((p.b - p.a + 1) / 3); });
    add('ok', 'More than 15 vehicles: ' + F.pk.length + ' packets (' + F.pk.map(p => p.a + '–' + p.b).join(', ') + ').');
    add(short.length ? 'block' : 'ok', short.length ? 'Jammer cover in each packet: packet ' + short.map(p => p.k).join(', ') + ' needs a jammer vehicle (1 in every 3 within the packet).' : 'Jammer cover in each packet: met.');
    const bad = !F.pkt2 || F.pkt2.id === F.c1.id || F.pkt2.id === F.c2Id || rankOf(F.pkt2) < 1;
    add(bad ? 'block' : 'ok', bad ? 'More than 15 vehicles: a 2nd packet commander is required.' : '2nd packet commander: ' + F.pkt2.rank + ' ' + F.pkt2.name + '.');
  }
  const preMiss = [['cdr', 'a convoy commander who is not proceeding on leave'], ['eme', 'EME jammer test before moving'], ['comms', 'dual comms (radio and mobile)'], ['bpj', 'BPJs and helmets for everyone'], ['brief', 'drivers briefed']].filter(([k]) => F.pre[k] === false).map(x => x[1]);
  add(preMiss.length ? 'block' : 'ok', preMiss.length ? 'Before moving: ' + preMiss.join(', ') + '.' : 'Before moving: EME jammer test, dual comms, BPJs and helmets, drivers briefed.');
  if (F.movType === 'WRD') add('ok', 'Ready in the WRD ground by ' + hm(F.rules.wrdReadyBy) + '; WRD closed by ' + hm(F.rules.wrdCloseBy) + '.');
  if (F.movType === 'Rearward') add(F.police ? 'ok' : 'warn', F.police ? 'Police patrol on the rearward route (4 patrol stretches), snap checkpoints, rescue service informed.' : 'Rearward route: ask for the police patrols.');
  if (F.leaveN && F.movType !== 'WRD') add('block', 'No leave parties except with a WRD.');
  if (F.movType === 'WRD') { if (F.leaveN) add(F.leaveN <= F.freeSeats ? 'ok' : 'warn', F.leaveN <= F.freeSeats ? 'Leave party of ' + F.leaveN + ': seats available in EAP vehicles (' + F.freeSeats + ' free).' : 'Leave party of ' + F.leaveN + ' but only ' + F.freeSeats + ' free seats in EAP vehicles. Add a TCV.'); }
  if (F.movType === 'Emergency') add(F.dep <= F.rules.qrfCutoff ? 'ok' : 'block', F.dep <= F.rules.qrfCutoff ? 'QRF moves before its cut-off (' + hm(F.rules.qrfCutoff) + ').' : 'Departure ' + hm(F.dep) + ' is after the QRF cut-off (' + hm(F.rules.qrfCutoff) + ').');
  if (F.movType === 'WRD') add(F.types.includes('Ambulance') ? 'ok' : 'block', F.types.includes('Ambulance') ? 'Ambulance with nursing assistant accompanies the WRD convoy.' : 'An ambulance must accompany every WRD convoy.');
  if (F.movType === 'Emergency') { add(F.types.includes('MRAP') ? 'ok' : 'warn', F.types.includes('MRAP') ? 'Emergency movement in an MRAP with the QRF.' : 'Emergency movements use an MRAP with the QRF. Without an MRAP, use a heavy QRF (4 × S/D Cabin incl. 2 × WB-300).'); add(rankOf(F.c1) >= 2 ? 'ok' : 'warn', 'Emergency movements are under command of an officer.'); if (F.emPriority) add('ok', 'Priority: ' + F.emPriority + '.'); }
  const soft = F.types.filter(t => SIM.SOFT_SKIN.includes(t)).length; if (soft && F.movType !== 'WRD' && F.movType !== 'Rearward' && F.types.some((t, i) => SIM.SOFT_SKIN.includes(t) && !F.jam[i + 1] && !F.jam[i] && !F.jam[i + 2])) add('warn', 'Soft-skin vehicles may move outside jammer cover in WRD / rearward movements only.');
  add(F.dep <= F.rules.cutoff ? 'ok' : 'block', F.dep <= F.rules.cutoff ? 'Departure ' + hm(F.dep) + ', before the cut-off (' + hm(F.rules.cutoff) + ').' : 'Departure ' + hm(F.dep) + ' is after the cut-off (' + hm(F.rules.cutoff) + '). No convoy may start after the cut-off.');
  if (F.estClose != null) add(F.estClose <= F.rules.closeBy ? 'ok' : 'warn', (F.estClose <= F.rules.closeBy ? 'Expected to close by about ' : 'Expected to close about ') + hm(F.estClose) + (F.estClose <= F.rules.closeBy ? ', before ' : ', after ') + 'the close time (' + hm(F.rules.closeBy) + ').');
  add('ok', 'BD and pickets to be clear by ' + hm(F.rules.bdClearBy) + '.');
  if (F.extent === 'inter') add('ok', 'Outside the brigade’s area: movement sanction by Movement Control.');
  // the week: no movement on Fridays, one WRD a week, rearward moves on one day a week
  const C = SIM.SOP_CFG; const day = String(F.date || '').slice(0, 3);
  if (F.date && C.noMoveDays.includes(day) && F.movType !== 'Emergency') add('block', 'No movement on ' + (day === 'Fri' ? 'Fridays' : day) + ' (emergency movements only).');
  const mine = F.others.filter(o => o.bid === F.bid);
  if (F.movType === 'WRD') { const w = mine.filter(o => o.mov === 'WRD'); add(w.length >= C.wrdPerWeek ? 'block' : 'ok', w.length >= C.wrdPerWeek ? 'Only ' + C.wrdPerWeek + ' WRD a week: ' + w.map(o => o.name + ' (' + o.date + ')').join(', ') + ' already planned.' : 'The brigade’s WRD for this week.'); }
  if (F.movType === 'Rearward' && F.date) { const days = [...new Set(mine.filter(o => o.mov === 'Rearward' && o.date !== F.date).map(o => o.date))]; add(days.length >= C.rearwardDaysPerWeek ? 'block' : 'ok', days.length >= C.rearwardDaysPerWeek ? 'Rearward movements run on one day a week; this brigade’s rearward day is ' + days.join(', ') + '.' : 'Rearward day for this week: ' + F.date + '.'); }
  if ((F.movType === 'WRD' || F.movType === 'Rearward') && F.date) { const clash = mine.filter(o => o.date === F.date && (o.mov === 'WRD' || o.mov === 'Rearward') && o.mov !== F.movType); if (clash.length) add('warn', 'Keep rearward movements apart from the WRD: ' + clash.map(o => o.name).join(', ') + ' on the same day.'); }
  if (F.movType === 'Rearward' && F.date && /^(Sat|Sun)/.test(F.date)) add('block', 'Rearward movements are not run at weekends, to keep them apart from the WRD.');
  if (F.isDraft && F.date) { const ahead = C.week.indexOf(F.date) - C.today; const due = F.movType === 'Rearward' ? C.rearwardSanctionDays : 1; const chain = C.sanctionChain[F.extent === 'inter' ? 'inter' : 'intra'].map(([w, t]) => w + ' ' + hm(t)).join(' → ');
    if (ahead < due) add('warn', 'Late request: the sanction chain (' + chain + ') runs on the day before the move' + (F.movType === 'Rearward' ? '; rearward moves 2–3 days ahead, plan approved the day before' : '') + '. An impromptu move needs formal approval of the ' + (F.extent === 'inter' ? 'formation' : 'brigade') + '.');
    else add('ok', 'Sanction chain in time: ' + chain + (F.movType === 'Rearward' ? ' (2–3 days ahead; plan approved the day before)' : ' on the day before') + '.'); }
  return out;
}
const blocks = list => list.filter(c => c.lvl === 'block');
function checksHTML(list, compact) {
  const ic = { ok: '✓', warn: '!', block: '✕' };
  const show = compact ? list.filter(c => c.lvl !== 'ok') : list;
  return '<ul class="sopl">' + show.map(c => '<li class="' + c.lvl + '"><i>' + ic[c.lvl] + '</i><span>' + esc(c.text) + '</span></li>').join('') + (compact && !show.length ? '<li class="ok"><i>✓</i><span>All movement SOP checks met.</span></li>' : '') + '</ul>';
}

/* ---------- planner ---------- */
newDraft = (orig => function () { const D = orig(); D.movType = 'Routine'; D.extent = 'intra'; D.qrf = true; D.jammers = null; D.pkt2Id = null; D.pkt3Id = null; D.emPriority = null;
  D.date = SIM.SOP_CFG.week[Math.min(SIM.SOP_CFG.today + 1, 6)]; D.lmgV = 1; D.pre = { cdr: true, eme: true, comms: true, bpj: true, brief: true }; D.police = true; D.leaveN = 0; return D; })(newDraft);
// the planner's default vehicle types and jammers follow the draft's movement type (packets for WRD / rearward)
SIM.defVType = (orig => function (n, i, c, m) { if (m === undefined && typeof PL !== 'undefined' && PL.D && PL.D.nVehicles === n) m = PL.D.movType; return orig(n, i, c, m); })(SIM.defVType);
// packet commanders for a draft: officers / JCOs who are not already 1st or 2nd commander
function autoPkt(D) { const pk = SIM.packetsOf(D.nVehicles, D.movType); const crews = SIM.crewsOf(D.brigadeId); const crew = crews.find(c => c.key === D.crewKey) || crews[0];
  const c1 = D.c1Id || crew.cdr.id, c2 = D.c2Id || crew.cdr2.id; const pool = crew.members.filter(m => m.id !== c1 && m.id !== c2 && rankOf(m) >= 1).sort((a, b) => rankOf(b) - rankOf(a));
  const ok = id => pool.some(m => m.id === id);
  const needP = pk.filter(p => p.kind !== 'hmt').length - 1;
  if (needP >= 1 && !ok(D.pkt2Id)) D.pkt2Id = (pool.find(m => m.id !== D.pkt3Id) || {}).id || null;
  if (needP >= 2 && !ok(D.pkt3Id)) D.pkt3Id = (pool.find(m => m.id !== D.pkt2Id) || {}).id || null;
  return { pk, pool }; }
// the planner's crew table uses the draft's own jammer fit
SIM.assignCrew = (orig => function (crew, n, types, c1, c2, jam) { if (!jam && typeof PL !== 'undefined' && PL.D && PL.D.nVehicles === n) jam = PL.D.jammers || SIM.defJammers(n, SIM.packetsOf(n, PL.D.movType)); return orig(crew, n, types, c1, c2, jam); })(SIM.assignCrew);
renderPlan = (orig => function () {
  orig(); const D = PL.D; const f = $('#plForm'); if (!f) return;
  if (D.step === 3 && D.route) {
    const roster = SIM.teamsOf(D.brigadeId); const items = [...f.querySelectorAll('.item')].slice(0, D.units.length);
    items.forEach((it, i) => { const u = D.units[i]; const t = roster.find(x => x.key === u.teamKey) || roster[0]; const rc = u.routeCat || t.cat; const low = SIM.CAT_ORDER.indexOf(t.cat) < SIM.CAT_ORDER.indexOf(rc);
      it.querySelector('.ih').insertAdjacentHTML('afterend', '<div class="catrow">' + catPill(t.cat) + '<span class="small">BD party of ' + t.partyN + ' · ' + esc(t.zone) + '</span></div>'
        + '<div class="grid2"><div><label>Route category of this area</label><select data-rcat="' + i + '">' + SIM.CAT_ORDER.slice().reverse().map(c => '<option value="' + c + '" ' + (c === rc ? 'selected' : '') + '>Cat ' + c + ' — ' + esc(SIM.BD_CATS[c].zone) + '</option>').join('') + '</select></div><div></div></div>'
        + (low ? '<div class="warn small">' + esc(t.name) + ' is a Cat ' + t.cat + ' team. A Cat ' + rc + ' area needs a Cat ' + rc + ' team or higher.</div>' : '')); });
    $$('[data-rcat]', f).forEach(b => b.onchange = () => { D.units[+b.dataset.rcat].routeCat = b.value; renderPlan(); });
  }
  if (D.step === 5) {
    const AP = autoPkt(D); if (D.rules.closeAuto !== false) D.rules.closeBy = SIM.sopClose(D.movType, D.rules);
    const F = sopFacts(D, true); const crew = F.crew;
    let h = '<div class="sopbox"><div class="sb-h"><b>Movement SOP</b><span>Type of movement, sanction, QRF and jammer cover.</span></div>'
      + '<div class="grid2"><div><label>Type of movement</label><select id="sopMov">' + SIM.MOV_TYPES.map(t => '<option ' + (t === D.movType ? 'selected' : '') + '>' + t + '</option>').join('') + '</select></div>'
      + '<div><label>Movement extent</label><select id="sopExt"><option value="intra" ' + (D.extent !== 'inter' ? 'selected' : '') + '>Within the brigade’s area</option><option value="inter" ' + (D.extent === 'inter' ? 'selected' : '') + '>Outside the brigade’s area</option></select></div></div>'
      + '<p class="tiny muted" style="margin:4px 0 0">' + esc(MOV_NOTE[D.movType]) + ' ' + (D.extent === 'inter' ? (AUTH.role === 'bde' ? 'Saving sends it to Movement Control for movement sanction.' : 'Sanctioned by Movement Control when you save.') : 'Sanctioned by the brigade.') + '</p>'
      + (D.movType === 'Emergency' ? '<label>Priority</label><select id="sopPri">' + EM_PRI.map(p => '<option ' + (p === D.emPriority ? 'selected' : '') + '>' + p + '</option>').join('') + '</select>' : '')
      + '<label class="chk"><input type="checkbox" id="sopQrf" ' + (D.qrf ? 'checked' : '') + '> QRF detailed (3 × S/D Cabin) — no movement without a QRF</label>'
      + '<div class="grid2"><div><label>Date of movement</label><select id="sopDate">' + SIM.SOP_CFG.week.map(d => '<option ' + (d === D.date ? 'selected' : '') + '>' + d + (SIM.SOP_CFG.noMoveDays.includes(d.slice(0, 3)) ? ' (no move)' : '') + '</option>').join('') + '</select></div>'
      + '<div><label>LMG vehicle</label><select id="sopLmg">' + Array.from({ length: F.n }, (_, k) => '<option value="' + (k + 1) + '" ' + (k + 1 === D.lmgV ? 'selected' : '') + '>Vehicle ' + (k + 1) + '</option>').join('') + '</select></div></div>'
      + (AP.pk.length > 1 ? '<div class="tiny muted" style="margin-top:8px">' + (SIM.SOP_CFG.packets.types.includes(D.movType) ? esc(D.movType) + ' convoys move' : 'More than 15 vehicles: the convoy moves') + ' in ' + AP.pk.length + ' packets: ' + AP.pk.map(p => 'packet ' + p.k + (p.kind ? ' (' + PKN[p.k] + ')' : '') + ' = vehicles ' + p.a + '–' + p.b).join(', ') + '. Packet 1 is led by the 1st commander' + (AP.pk[0].kind ? '; packet 3 (civil HMTs) is closed by the 2nd commander' : '') + '.</div><div class="grid2">'
        + [['sopPkt2', 'pkt2Id', 2], ['sopPkt3', 'pkt3Id', 3]].slice(0, AP.pk.filter(p => p.kind !== 'hmt').length - 1).map(([id, k, no]) => '<div><label>Packet ' + no + ' commander</label><select id="' + id + '"><option value="">— choose —</option>' + AP.pool.map(m => '<option value="' + m.id + '" ' + (m.id === D[k] ? 'selected' : '') + '>' + esc(m.rank + ' ' + m.name) + '</option>').join('') + '</select></div>').join('') + '</div>' : '')
      + (D.movType === 'WRD' ? '<div class="grid2"><div><label>Leave party (people)</label><input type="number" id="sopLeave" min="0" max="200" value="' + (+D.leaveN || 0) + '"></div><div class="tiny muted" style="margin-top:26px">Leave parties move only with a WRD.</div></div>' : '')
      + (D.movType === 'Rearward' ? '<label class="chk"><input type="checkbox" id="sopPol" ' + (D.police !== false ? 'checked' : '') + '> Police patrols on the route (4 stretches) and snap checkpoints</label>' : '')
      + '<div class="sb-sub">Before moving</div><div class="sopchk">' + [['cdr', 'Convoy commander not going on leave'], ['eme', 'EME jammer test'], ['comms', 'Dual comms (radio + mobile)'], ['bpj', 'BPJs and helmets'], ['brief', 'Drivers briefed']].map(([k, l]) => '<label class="chk"><input type="checkbox" data-pre="' + k + '" ' + (D.pre[k] !== false ? 'checked' : '') + '> ' + l + '</label>').join('') + '</div>'
      + '<p class="tiny muted" style="margin:6px 0 0">Convoy commander for ' + F.n + ' vehicles: ' + esc(SIM.cmdNeed(F.n).text) + '. Jammer vehicles are set per vehicle below (default: 1 in every 3, WB-300). Vehicles keep 50 m apart.</p>'
      + checksHTML(sopChecks(F), true) + '</div>';
    const h2 = f.querySelector('h2'); if (h2) h2.insertAdjacentHTML('afterend', h);
    const jam = F.jam;
    $$('[data-vt]', f).forEach(sel => { const i = +sel.dataset.vt; sel.insertAdjacentHTML('afterend', '<select class="jamsel" data-jam="' + i + '" title="Jammer fitted to vehicle ' + i + '"><option value="">No jammer</option><option ' + (jam[i] === 'WB-300' ? 'selected' : '') + '>WB-300</option><option ' + (jam[i] === 'MP-300' ? 'selected' : '') + '>MP-300</option></select>'); });
    $$('[data-jam]', f).forEach(b => b.onchange = () => { D.jammers = Object.assign({}, D.jammers || SIM.defJammers(D.nVehicles)); D.jammers[+b.dataset.jam] = b.value || null; renderPlan(); });
    const nv = $('#fN', f); if (nv) { const prev = nv.onchange; nv.onchange = e => { if (D.jammers) { for (const k of Object.keys(D.jammers)) if (+k > (+nv.value || 0)) delete D.jammers[k]; } prev && prev(e); }; }
    const on = (id, fn) => { const e = $('#' + id, f); if (e) e.onchange = () => { fn(e); renderPlan(); }; };
    on('sopMov', e => { D.movType = e.value; D.jammers = null; if (D.movType === 'Emergency' && !D.emPriority) D.emPriority = EM_PRI[0]; });
    on('sopExt', e => D.extent = e.value); on('sopQrf', e => D.qrf = e.checked); on('sopPri', e => D.emPriority = e.value); on('sopPkt2', e => D.pkt2Id = e.value || null); on('sopPkt3', e => D.pkt3Id = e.value || null);
    on('sopDate', e => D.date = e.value.replace(' (no move)', '')); on('sopLmg', e => D.lmgV = +e.value); on('sopPol', e => D.police = e.checked); on('sopLeave', e => D.leaveN = Math.max(0, Math.min(200, +e.value || 0)));
    $$('[data-pre]', f).forEach(b => b.onchange = () => { D.pre[b.dataset.pre] = b.checked; renderPlan(); });
  }
  if (D.step === 6) {
    const r = D.rules; if (r.closeAuto !== false) r.closeBy = SIM.sopClose(D.movType, r); const tm = (id, k, l, n) => '<div class="item"><label style="margin-top:0">' + l + '</label><input type="time" id="' + id + '" value="' + hm(r[k]) + '"><div class="tiny muted" style="margin-top:4px">' + n + '</div></div>';
    f.insertAdjacentHTML('beforeend', '<div class="sec-title">Movement SOP times</div>'
      + tm('sopBd', 'bdClearBy', 'BD and pickets clear by', 'Amber alert if any BD area or picket is not ready by this time.')
      + tm('sopCut', 'cutoff', 'Cut-off: no convoy starts after', 'Release is not available after the cut-off. Red alert if a convoy has not left by then.')
      + '<div class="item"><label style="margin-top:0">Season</label><select id="sopSeason"><option value="winter" ' + (r.season !== 'summer' ? 'selected' : '') + '>Winter (close by ' + hm(r.closeWinter) + ')</option><option value="summer" ' + (r.season === 'summer' ? 'selected' : '') + '>Summer (close by ' + hm(r.closeSummer) + ')</option></select></div>'
      + tm('sopClose', 'closeBy', 'Movement closed by', 'Red alert if the convoy is still on the road at this time. Set from the season' + (D.movType === 'WRD' ? ' (WRD: ' + hm(r.wrdCloseBy) + ')' : '') + (r.closeAuto === false ? '; changed by hand.' : '.'))
      + (D.movType === 'Emergency' ? tm('sopQrfCut', 'qrfCutoff', 'QRF cut-off', 'The QRF may not start after this time.') : '')
      + (D.movType === 'WRD' ? tm('sopWrdRdy', 'wrdReadyBy', 'WRD convoy ready in the WRD ground by', 'Formed up with the ambulance and MP cover.') : ''));
    [['sopBd', 'bdClearBy'], ['sopCut', 'cutoff'], ['sopClose', 'closeBy'], ['sopQrfCut', 'qrfCutoff'], ['sopWrdRdy', 'wrdReadyBy']].forEach(([id, k]) => { const e = $('#' + id, f); if (e) e.onchange = () => { const v = toMin(e.value); if (v != null) { r[k] = v; if (k === 'closeBy') r.closeAuto = false; } }; });
    { const e = $('#sopSeason', f); e.onchange = () => { r.season = e.value; if (r.closeAuto !== false) r.closeBy = SIM.sopClose(D.movType, r); renderPlan(); }; }
  }
  if (D.step === 7) {
    const list = sopChecks(sopFacts(D, true)); const sum = $('.summary', f);
    const h = '<div class="sec-title">Movement SOP check</div>' + checksHTML(list) + (blocks(list).length ? '<div class="warn">Fix the items marked ✕ before saving.</div>' : '')
      + (D.extent === 'inter' && AUTH.role === 'bde' ? '<div class="okmsg">This movement leaves the brigade’s area. Saving sends it to Movement Control for sanction; it joins the operation once sanctioned.</div>' : '');
    if (sum) sum.insertAdjacentHTML('afterend', h); else f.insertAdjacentHTML('beforeend', h);
    if (blocks(list).length) $('#plNext').disabled = true; else if (D.route && D.extent === 'inter' && AUTH.role === 'bde') $('#plNext').textContent = 'Send for sanction';
  }
})(renderPlan);

/* ---------- movement sanction ---------- */
S.sanQ = []; let SANSEQ = 1; const SANX = { approving: false, saving: null };
SIM.finalisePlan = (orig => function (P) { const D = SANX.saving; if (D && !P.vehicles) { P.date = D.date || P.date; P.lmgV = D.lmgV; P.pre = Object.assign({}, D.pre); P.pkt3Id = D.pkt3Id || null; if (D.movType === 'Rearward') { P.police = D.police !== false; P.leaveN = +D.leaveN || 0; } } return orig(P); })(SIM.finalisePlan);
// field reports for the two problems the SOP calls out on the move (they do not cancel the movement)
if (typeof PROBLEMS !== 'undefined' && !PROBLEMS.some(p => p[0] === 'Overtaking')) PROBLEMS.splice(PROBLEMS.length - 1, 0, ['Overtaking', 'truck'], ['Pick-up / drop-off on the move', 'people']);
savePlan = (orig => function () {
  const D = PL.D; if (!D || !D.route) return orig();
  const list = sopChecks(sopFacts(D, true)); if (blocks(list).length) { showToast('Not saved: ' + esc(blocks(list)[0].text), true); return; }
  if (D.extent === 'inter' && AUTH.role === 'bde' && !SANX.approving) {
    const B = BDE(D.brigadeId); S.sanQ.push({ id: 'SR' + (SANSEQ++), D: JSON.parse(JSON.stringify(D)), bid: D.brigadeId, bname: B.name, name: D.name, status: 'pending' }); HOME.built = false;
    go('#/'); setTimeout(() => showToast('✓ ' + esc(D.name) + ' sent to Movement Control for movement sanction.'), 300); return;
  }
  const before = S.plans.length; SANX.saving = D; try { orig(); } finally { SANX.saving = null; }
  if (S.plans.length > before) { const P = S.plans[S.plans.length - 1]; P.sanction = { extent: D.extent || 'intra', status: 'approved', by: D.extent === 'inter' || AUTH.role !== 'bde' ? 'Movement Control' : P.brigade.name }; }
})(savePlan);
function sanReqHTML(q, sec) {
  const D = q.D; const F = sopFacts(D, true); const list = sopChecks(F);
  return '<div class="sanq-i ' + q.status + '"><div class="sq-h"><b>' + esc(q.name) + '</b><span>' + esc(q.bname) + ' · ' + esc(D.movType) + ' · ' + esc(D.stops[0].name) + ' → ' + esc(D.stops[D.stops.length - 1].name) + ' · ' + km(D.L) + ' km · ' + F.n + ' vehicles · departs ' + hm(D.dep) + '</span></div>'
    + checksHTML(list, true)
    + (q.status === 'pending' ? (sec ? '<div class="tc-a"><button class="tbtn primary" data-sqok="' + q.id + '">Sanction movement</button><button class="tbtn" data-sqno="' + q.id + '">Not sanctioned</button></div>' : '<div class="small muted">Waiting for Movement Control.</div>')
      : '<div class="small"><b>' + (q.status === 'approved' ? 'Sanctioned by Movement Control' : 'Not sanctioned by Movement Control') + '</b>' + (q.status === 'approved' && q.planId ? ' · <a href="' + convoyHash(plan(q.planId)) + '">open the convoy</a>' : '') + '</div>') + '</div>';
}
function renderSanQ(sec, bid) {
  const el = $(sec ? '#sanQh' : '#sanQb'); if (!el) return; const list = S.sanQ.filter(q => sec ? true : q.bid === bid); const pend = list.filter(q => q.status === 'pending');
  if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = '<section class="panel sanq"><div class="ph"><div><h2>Movement sanction' + (pend.length ? ' · ' + pend.length + ' waiting' : '') + '</h2><div class="phint">' + (sec ? 'Movements outside a brigade’s area need your sanction before they join the operation.' : 'Movements outside your area wait for Movement Control’s sanction.') + '</div></div></div><div class="pb">' + list.slice().reverse().map(q => sanReqHTML(q, sec)).join('') + '</div></section>';
  $$('[data-sqok]', el).forEach(b => b.onclick = () => { const q = S.sanQ.find(x => x.id === b.dataset.sqok); if (!q) return; const keep = PL.D; PL.D = q.D; SANX.approving = true; const before = S.plans.length; try { savePlan(); } finally { SANX.approving = false; } if (S.plans.length > before) { const P = S.plans[S.plans.length - 1]; P.sanction = { extent: 'inter', status: 'approved', by: 'Movement Control' }; q.status = 'approved'; q.planId = P.id; liveEvent(P.id, 'Movement Control', 'Movement sanctioned: ' + P.name + ' (' + P.brigade.name + ').', { kind: 'brigade', toast: false }); } else PL.D = keep; });
  $$('[data-sqno]', el).forEach(b => b.onclick = () => { const q = S.sanQ.find(x => x.id === b.dataset.sqno); if (!q) return; q.status = 'rejected'; HOME.built = false; showToast(esc(q.name) + ' not sanctioned. ' + esc(q.bname) + ' can see this on its dashboard.'); renderSanQ(sec, bid); });
}
buildHome = (orig => function () { orig(); const k = $('#kpis'); if (k && !$('#sanQh')) k.insertAdjacentHTML('afterend', '<div id="sanQh"></div>'); renderSanQ(true); })(buildHome);
buildBdeHome = (orig => function (bid) { orig(bid); const k = $('#bKpis'); if (k && !$('#sanQb')) k.insertAdjacentHTML('afterend', '<div id="sanQb"></div>'); renderSanQ(false, bid); })(buildBdeHome);

/* ---------- convoy screen ---------- */
function pkName(P, id) { const m = id && P.crew.members.find(x => x.id === id); return m ? m.rank + ' ' + m.name : 'not set'; }
function sopCardHTML(P, now) {
  const T = TLof(P.id); const F = sopFacts(P, false); const list = sopChecks(F); const r = P.rules;
  const jv = P.vehicles.filter(v => v.jammer).map(v => v.n + (v.jammer === 'MP-300' ? ' (MP-300)' : '')).join(', ');
  const kv = [['Movement', esc(P.movType) + (P.emPriority ? ' · ' + esc(P.emPriority) : '')], ['Sanction', P.sanction.extent === 'inter' ? 'Outside the brigade’s area · sanctioned by ' + esc(P.sanction.by) : 'Within the brigade’s area · sanctioned by ' + esc(P.sanction.by)],
    ['QRF', P.qrf ? '3 × S/D Cabin with the convoy' : '<b style="color:var(--red)">none</b>'], ['Jammers', 'Vehicles ' + esc(jv || '—')], ['Speed limit', r.speedLimit + ' km/h' + (P._sopSpeed ? (P.movType === 'WRD' ? ' (WRD convoy)' : r.speedLimit === 40 ? ' (heavy vehicles)' : ' (light vehicles)') : '')],
    ['BD / pickets clear', 'by ' + hm(r.bdClearBy) + ' · ' + (T.bdReady <= now ? 'ready ' + hm(T.bdReady) : 'expected ' + hm(T.bdReady)) + (T.bdReady > r.bdClearBy ? ' <b style="color:var(--amber)">late</b>' : '')],
    ['Cut-off / close', (P.movType === 'Emergency' ? 'QRF by ' + hm(r.qrfCutoff) + ' · ' : '') + 'start by ' + hm(r.cutoff) + ' · closed by ' + hm(r.closeBy) + (r.closeAuto !== false ? ' (' + (P.movType === 'WRD' ? 'WRD, ' : '') + (r.season === 'summer' ? 'summer' : 'winter') + ')' : '')],
    ['Date', esc(P.date || '—') + (P.movType === 'WRD' ? ' · ready in the WRD ground by ' + hm(r.wrdReadyBy) : '')],
    ['Packets', P.packets && P.packets.length > 1 ? P.packets.map((p, j) => 'P' + p.k + (p.kind ? ' ' + PKN[p.k] : '') + ' veh ' + p.a + '–' + p.b + ' (' + esc(j === 0 ? P.cmd1 : p.kind === 'hmt' ? P.cmd2 : pkName(P, j === 1 ? P.pkt2Id : P.pkt3Id)) + ')').join(' · ') : 'One packet'],
    ['Before moving', 'LMG on vehicle ' + (P.lmgV || 1) + ' · ' + [['eme', 'EME jammer test'], ['comms', 'dual comms'], ['bpj', 'BPJs and helmets'], ['brief', 'drivers briefed']].filter(([k]) => (P.pre || {})[k] !== false).map(x => x[1]).join(', ')]]
    .concat(P.movType === 'Rearward' ? [['Rearward', (P.leaveN ? 'leave party of ' + P.leaveN + ' · ' : '') + (P.police ? 'police patrol on the route' : '<b style="color:var(--amber)">no police patrol</b>')]] : [])
    .concat([['Movement control', esc(SIM.SOP_CFG.control[0] + ' → ' + P.brigade.name + ' MOVCON → convoy commander ' + P.cmd1)]]);
  return '<section class="card2 sopcard"><div class="c2h"><span>Movement SOP</span><span>' + (blocks(list).length ? '<b style="color:var(--red)">' + blocks(list).length + ' not met</b>' : list.some(c => c.lvl === 'warn') ? '<b style="color:var(--amber)">' + list.filter(c => c.lvl === 'warn').length + ' to note</b>' : '<b style="color:var(--green)">all met</b>') + '</span></div>'
    + '<dl class="kv2">' + kv.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') + '</dl>' + checksHTML(list, true) + '</section>';
}
convoyNowHTML = (orig => function (P, now, c) { return orig(P, now, c) + sopCardHTML(P, now); })(convoyNowHTML);
vehiclesHTML = (orig => function (P, now, c) {
  const n = P.vehicles.length; const nJ = P.vehicles.filter(v => v.jammer).length;
  const pks = P.packets && P.packets.length > 1 ? P.packets : null; const pkCell = v => pks ? '<td class="num">P' + pks.find(p => v.n >= p.a && v.n <= p.b).k + '</td>' : '';
  const rows = P.vehicles.map((v, i) => '<tr><td class="num">' + v.n + '</td>' + pkCell(v) + '<td>' + esc(MILV.name(v.type)) + (v.n === (P.lmgV || 1) ? ' <span class="lmg">LMG</span>' : '') + (i === 0 ? '<div class="tiny" style="color:var(--navy);font-weight:700">1st commander</div>' : i === n - 1 ? '<div class="tiny" style="color:var(--navy);font-weight:700">2nd commander</div>' : '') + '</td><td>' + (v.jammer ? '<span class="jdot">' + (v.jammer === 'MP-300' ? 'M' : 'J') + '</span> ' + esc(v.jammer) : '<span class="muted">—</span>') + '</td><td class="num' + (v.crew > v.seats ? ' bad' : '') + '">' + v.crew + ' / ' + v.seats + '</td><td class="small">' + (SIM.SOFT_SKIN.includes(v.type) ? 'Soft skin: driver and co-driver only' : 'EAP') + '</td></tr>').join('');
  return '<section class="card2"><div class="c2h"><span>Convoy order and jammer cover</span><span>' + nJ + ' of ' + n + ' fitted · 50 m apart · ' + P.rules.speedLimit + ' km/h</span></div><table class="t"><tr><th>#</th>' + (pks ? '<th>Packet</th>' : '') + '<th>Vehicle</th><th>Jammer</th><th>Aboard / seats</th><th>Protection</th></tr>' + rows + '</table></section>' + orig(P, now, c);
})(vehiclesHTML);
unitsHTML = (orig => function (P, now) {
  let h = '<section class="card2"><div class="c2h"><span>BD parties (movement SOP)</span><span>category by threat zone</span></div>';
  P.units.forEach((u, i) => { const t = u.team; const rc = u.routeCat || t.cat; const low = SIM.CAT_ORDER.indexOf(t.cat) < SIM.CAT_ORDER.indexOf(rc);
    h += '<div class="bdp"><div class="bdp-h"><span class="sw" style="background:' + UCOL[i % UCOL.length] + '"></span><b>' + esc(t.name) + '</b> ' + catPill(t.cat) + '<span class="small muted">' + esc(t.zone) + ' · area Cat ' + esc(rc) + '</span></div>'
      + (low ? '<div class="warn small">Area is Cat ' + esc(rc) + '; ' + esc(t.name) + ' is Cat ' + esc(t.cat) + '.</div>' : '')
      + '<div class="bdp-p">' + t.party.map(([r, k]) => '<span>' + k + ' × ' + esc(r) + '</span>').join('') + '</div>'
      + '<details class="more"><summary>Equipment (' + t.kit.length + ')</summary><div class="small">' + t.kit.map(esc).join(' · ') + '</div></details></div>'; });
  return orig(P, now) + h + '</section>';
})(unitsHTML);
releaseHTML = (orig => function (P, now, ready, notBack) {
  const cut = P.movType === 'Emergency' ? Math.min(P.rules.cutoff, P.rules.qrfCutoff) : P.rules.cutoff;
  if (now > cut && cut !== P.rules.cutoff) return '<div class="act act-wait"><div class="act-t"><b>QRF cut-off passed (' + hm(cut) + ')</b><span>The QRF may not start after its cut-off. ' + esc(P.name) + ' stays at ' + esc(P.from) + '; ask Movement Control for direction.</span></div></div>';
  if (now > P.rules.cutoff) return '<div class="act act-wait"><div class="act-t"><b>Cut-off passed (' + hm(P.rules.cutoff) + ')</b><span>No convoy may start after the cut-off. ' + esc(P.name) + ' stays at ' + esc(P.from) + '; ask Movement Control for direction.</span></div></div>';
  return orig(P, now, ready, notBack);
})(releaseHTML);

/* ---------- movement statistics and holdings ---------- */
function sopStatsHTML(bid) {
  const C = SIM.SOP_CFG; const plans = S.plans.filter(P => !bid || P.brigade.id === bid); const nb = bid ? 1 : SIM.BRIGADES.length; const H = k => C.holdings[k] * nb;
  const days = C.week.filter(d => plans.some(P => P.date === d)); if (!days.length) return '';
  const EAP = ['S/D Cabin (EAP)', 'TCV (EAP)', 'MRAP'];
  const cell = (v, h) => '<td class="num' + (v > h ? ' bad' : '') + '">' + v + ' <span class="faint">/ ' + h + '</span></td>';
  const rows = days.map(d => { const ps = plans.filter(P => P.date === d); const by = {}; ps.forEach(P => by[P.movType] = (by[P.movType] || 0) + 1);
    const veh = ps.reduce((a, P) => a + P.vehicles.length, 0); const wb = ps.reduce((a, P) => a + P.vehicles.filter(v => v.jammer === 'WB-300').length, 0); const mp = ps.reduce((a, P) => a + P.vehicles.filter(v => v.jammer === 'MP-300').length, 0);
    const eap = ps.reduce((a, P) => a + P.vehicles.filter(v => EAP.includes(v.type)).length, 0); const teams = new Map(); ps.forEach(P => P.units.forEach(u => teams.set(u.team.brigade + u.team.key, u.team.dogs || 0)));
    const dogs = [...teams.values()].reduce((a, b) => a + b, 0); const leave = ps.reduce((a, P) => a + (P.movType === 'Rearward' ? (+P.leaveN || 0) : 0), 0); const inter = ps.filter(P => P.sanction && P.sanction.extent === 'inter').length;
    return '<tr><td><b>' + esc(d) + '</b></td><td class="num">' + ps.length + '</td><td class="small">' + SIM.MOV_TYPES.filter(t => by[t]).map(t => by[t] + ' ' + t).join(', ') + '</td><td class="num">' + inter + '</td><td class="num">' + veh + '</td>' + cell(wb, H('WB-300')) + cell(mp, H('MP-300')) + cell(eap, H('EAP')) + cell(dogs, H('dogs')) + '<td class="num">' + (leave || '—') + '</td></tr>'; }).join('');
  const nd = C.week.filter(d => C.noMoveDays.includes(d.slice(0, 3)));
  return '<div class="sect" id="' + (bid ? 'sopStatsB' : 'sopStatsH') + '"><div class="sh"><div><h2>Movement statistics and holdings</h2><p>Movements per day against ' + (bid ? 'the brigade’s' : 'the division’s') + ' jammer, EAP-vehicle and dog holdings. No movement on ' + esc(nd.join(', ') || '—') + '. Control: ' + esc(C.control.join(' → ')) + '.</p></div></div>'
    + '<div class="panel"><div class="pb" style="padding:0 0 4px;overflow-x:auto"><table class="t"><tr><th>Day</th><th>Moves</th><th>Type</th><th>Outside area</th><th>Vehicles</th><th>WB-300 / held</th><th>MP-300 / held</th><th>EAP vehicles / held</th><th>Dogs / held</th><th>On leave</th></tr>' + rows + '</table></div></div></div>';
}
buildHome = (orig => function () { orig(); const g = $('#cgroups'); const old = $('#sopStatsH'); if (old) old.remove(); const sec = g && g.closest('.sect'); if (sec) sec.insertAdjacentHTML('afterend', sopStatsHTML(null)); })(buildHome);
buildBdeHome = (orig => function (bid) { orig(bid); const g = $('#bCards'); const old = $('#sopStatsB'); if (old) old.remove(); const sec = g && g.closest('.sect'); if (sec) sec.insertAdjacentHTML('afterend', sopStatsHTML(bid)); })(buildBdeHome);

/* ---------- examples: a postponed movement, and sanction requests already sent ---------- */
cstate = (orig => function (P, now) { const c = orig(P, now); const T = TLof(P.id); if (T && T.postponed && now >= T.postponed.t) { c.status = 'Postponed — cut-off passed'; c.col = 'grey'; } return c; })(cstate);
// new plans are numbered after the scripted convoys and the requests already in the queue
newDraft = (orig => function () { const D = orig(); const n = S.plans.length + S.sanQ.filter(q => q.status !== 'approved').length + 1; D.name = 'Convoy ' + n; D.code = 'MV-' + String(n).padStart(2, '0') + '/D'; D.callsign = 'BLUE ' + n; return D; })(newDraft);
function exampleDraft(o) {
  const D = newDraft(); const B = SIM.BRIGADES.find(b => b.id === o.bde);
  Object.assign(D, { brigadeId: o.bde, base: o.stops[0], medical: o.stops[0], name: o.name, code: o.code, callsign: o.callsign, title: o.title, blurb: o.blurb, dep: o.dep, cargo: o.cargo, nVehicles: o.n, movType: o.mov || 'Routine', extent: 'inter', date: o.date, crewKey: o.crew || '1', step: 7 });
  D.stops = o.stops.map(n => { const p = SIM.placeByName(n); return { x: p.x, y: p.y, name: n }; });
  D.route = SIM.buildRoute(D.stops); D.S = SIM.cum(D.route); D.L = D.S[D.S.length - 1];
  D.checkpoints = o.cps.map((f, i) => { const p = SIM.atS(D.route, D.S, f * D.L); return { x: p.x, y: p.y, s: f * D.L, name: 'Checkpoint ' + (i + 1), halt: 10 }; });
  D.pickets = o.pks.map(f => { const s = f * D.L, p = SIM.atS(D.route, D.S, s), d = 450; return { x: Math.round(p.x + Math.cos(p.h + Math.PI / 2) * d), y: Math.round(p.y + Math.sin(p.h + Math.PI / 2) * d), s, strength: 1, watchA: Math.max(0, s - 1500), watchB: Math.min(D.L, s + 1500) }; });
  D.units = SIM.TEAM_KEYS.slice(0, o.units || 4).map(k => ({ teamKey: k, toKm: null, laterBy: 0 })); const L = D.L / 1000; D.units.forEach((u, i) => { if (i < D.units.length - 1) u.toKm = +(L * (i + 1) / D.units.length).toFixed(1); });
  return { id: 'SR' + (SANSEQ++), D, bid: o.bde, bname: B.name, name: o.name, status: o.status, note: o.note };
}
function seedSanQ() {
  if (SANX.seeded || !S.plans.length) return; SANX.seeded = true;
  S.sanQ.push(exampleDraft({ bde: 'BDE-D', name: 'Convoy 21', code: 'MV-21/D', callsign: 'BLUE 21', title: 'Ammunition to Summit Post — outside the brigade’s area', blurb: 'Sent by Brigade D for movement sanction. Sanction it to add it to the operation.', stops: ['Base Kite', 'Eagle Rock', 'Thornfield', 'Summit Post'], dep: 10 * 60 + 45, n: 6, cargo: 'Ammunition', date: 'Wed 3 Dec', cps: [0.35, 0.7], pks: [0.2, 0.45, 0.65, 0.85], units: 3, status: 'pending' }));
  S.sanQ.push(exampleDraft({ bde: 'BDE-A', name: 'Convoy 22', code: 'MV-22/D', callsign: 'BLUE 22', title: 'Stores to Stonebridge — outside the brigade’s area', blurb: '', stops: ['Base Falcon', 'Ashford', 'Southmere', 'Stonebridge'], dep: 10 * 60 + 40, n: 6, cargo: 'Rations and stores', date: 'Thu 4 Dec', cps: [0.35, 0.7], pks: [0.25, 0.5, 0.75], status: 'rejected', note: 'Not sanctioned: the route passes through Brigade B’s area, which has no BD clearance that day. Re-plan for another day.' }));
}
renderSanQ = (orig => function (sec, bid) { seedSanQ(); return orig(sec, bid); })(renderSanQ);
sanReqHTML = (orig => function (q, sec) { const h = orig(q, sec); return q.note ? h.replace(/<\/div>$/, '<div class="small" style="margin-top:4px">' + esc(q.note) + '</div></div>') : h; })(sanReqHTML);
// a postponed convoy never leaves: keep every screen saying so
const PPN = (P, now) => { const T = TLof(P.id); return T && T.postponed ? { T, after: now >= T.postponed.t } : null; };
cstate = (orig => function (P, now) { const c = orig(P, now); const p = PPN(P, now); if (p) { c.departed = false; c.stopped = false; if (!p.after && now >= P.dep - 5) { c.status = 'Held at ' + P.from + ' — waiting for ' + p.T.postponed.team; c.col = 'amber'; } } return c; })(cstate);
phasesOf = (orig => function (P, now) { const ph = orig(P, now); const p = PPN(P, now); if (p && p.after) { ph[2] = { l: 'Not released — cut-off', done: false, now: false, bad: true, t: p.T.postponed.t }; ph[3] = { l: 'Movement postponed', done: true, now: false, bad: true, t: p.T.postponed.t }; } return ph; })(phasesOf);
keyMoments = (orig => function (P, now) { const out = orig(P, now); const p = PPN(P, now); if (p) { const i = out.findIndex(o => /^Convoy left /.test(o.text)); if (i >= 0) out[i].done = false; if (p.after) out.splice(i + 1, 0, { text: 'Movement postponed: cut-off passed before ' + p.T.postponed.team + ' was back', t: p.T.postponed.t, done: true }); } return out; })(keyMoments);
convoyNowHTML = (orig => function (P, now, c) { let h = orig(P, now, c); const p = PPN(P, now); if (p && p.after) { const d = hm(p.T.dep); h = h.replace('Planned departure ' + d, 'Movement postponed — the cut-off passed').replace('<b class="num">' + d + '</b>', '<b class="num">—</b>').replace('<i>planned ' + hm(P.dep) + '</i>', '<i>postponed · planned ' + hm(P.dep) + '</i>').replace(/ · ~\d\d:\d\d/, ''); } return h; })(convoyNowHTML);
