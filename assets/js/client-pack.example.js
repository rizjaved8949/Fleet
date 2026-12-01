// Client pack (template). Copy this file to client-pack.js in the same folder and fill in real names and figures.
// client-pack.js is git- and Vercel-ignored, and index.html loads it only when the simulator is opened from this computer
// (file:// or localhost), so real details never reach GitHub or the public site.
(function () {
  const PACK = {
    // brigade display names, e.g. 'BDE-A': { name: '...', callsign: '...', cdr: '...' }
    brigades: {},
    // readiness by brigade, e.g. 'BDE-A': { WB: 24, MP: 16, unfitWB: 3, unfitMP: 2, SC: 16, DC: 24, TCV: 12, AESD: 3, TD: 1 }
    readiness: {},
    hubLabel: null,     // name shown for the central camp
    rearLabel: null,    // name shown for the rear cantonment
    leaveTotal: null    // people going on leave with one WRD
  };
  if (typeof SIM === 'undefined') return;
  for (const [id, o] of Object.entries(PACK.brigades)) { const b = SIM.BRIGADES.find(x => x.id === id); if (b) Object.assign(b, o); }
  Object.assign(SIM.SOP_CFG.readiness, PACK.readiness);
  if (PACK.hubLabel) SIM.SOP_CFG.hub.label = PACK.hubLabel;
  if (PACK.rearLabel) SIM.SOP_CFG.rear.label = PACK.rearLabel;
  if (PACK.leaveTotal) SIM.SOP_CFG.leave.total = PACK.leaveTotal;
})();
