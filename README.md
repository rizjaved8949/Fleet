# MOVCON — Convoy Planning & Monitoring (simulator)

A browser-based training simulator for planning and monitoring military convoys. Brigades plan convoys, send their BD (bomb-disposal / route-clearance) teams to clear the route, post pickets at safe points, release the convoy and report to a central Movement Control, which monitors every brigade in real time.

> **Synthetic data only.** Every place, unit, person and event is invented. There is no backend: the whole simulation runs in the browser.

---

## Deploy on Vercel

The site is plain static HTML, CSS and JavaScript. There is no build step and nothing to install.

1. **Push this folder to a GitHub repository** (see [Put it on GitHub](#put-it-on-github) below).
2. In Vercel, choose **Add New… → Project** and **import** that repository.
3. Use these settings (Vercel normally detects them on its own):

   | Setting | Value |
   |---|---|
   | Framework Preset | **Other** |
   | Root Directory | `./` (the folder that contains `index.html`) |
   | Build Command | *leave empty* |
   | Output Directory | *leave empty* (or `.`) |
   | Install Command | *leave empty* |

4. Click **Deploy**. Every later push to the main branch redeploys automatically, and pull requests get preview links.

`vercel.json` adds clean URLs and basic security headers. `.vercelignore` keeps local backups out of the deployment.

### Put it on GitHub

```bash
git init
git add .
git commit -m "MOVCON convoy simulator"
git branch -M main
git remote add origin https://github.com/<your-account>/<your-repo>.git
git push -u origin main
```

### Deploy from the command line instead (optional)

```bash
npm i -g vercel
vercel          # first run links the folder to a project and makes a preview deployment
vercel --prod   # production deployment
```

---

## Run it locally

Open `index.html` directly in Chrome, Edge or Firefox. It also works from `file://`.

Or serve the folder, which is closer to how Vercel serves it:

```bash
npx serve .            # then open http://localhost:3000
# or
python -m http.server  # then open http://localhost:8000
```

---

## Demo accounts

| Role | Username | Password | Sees |
|---|---|---|---|
| Movement Control | `movcon` | `demo123` | All brigades, all convoys, every team and picket |
| Brigade A (FALCON) | `bde.a` | `demo123` | Brigade A only |
| Brigade B (HAWK) | `bde.b` | `demo123` | Brigade B only |
| Brigade C (OWL) | `bde.c` | `demo123` | Brigade C only |
| Brigade D (RAVEN) | `bde.d` | `demo123` | Brigade D only |

The login screen fills in these credentials for you.

---

## How to use it

1. **Sign in** as Movement Control or as a brigade.
2. Press **Play** in the top bar. At **1×**, a full convoy operation takes about **17 minutes**. Use **2×, 3×, 5×, 10× or 25×** to run it faster, click the timeline bar to jump to a moment, or press the **space bar** to play and pause.
3. Watch it unfold on the map and in the live feed:
   - **BD transport:** all BD teams leave the base together. The transport drives along the route and drops each team at the start of its area.
   - **Clearance:** each team clears its stretch on foot. When it reaches a picket post, it drops that **soldier** off at the road, and the soldier walks up to the post.
   - **Release:** when the route is cleared and the pickets are in position, the brigade releases the convoy, which moves from checkpoint to checkpoint.
   - **Return:** the transport collects every team on the way back. The pickets stay in place until the convoy has passed, and are then collected.
4. **Brigade users** confirm field reports, mark team and picket steps, release the convoy and send updates to Movement Control. **Movement Control users** monitor every brigade and acknowledge red alerts.
5. **Plan a new convoy** from a dashboard. You set the route, checkpoints, BD team areas and how the teams travel. Pickets can be placed automatically every 100 m, 200 m, 500 m, 1 km and so on, and you choose the soldier for each post. Then you set the movement type, the vehicles and jammers, and the alert rules and SOP times.
6. **Movement SOP.** The planner checks every convoy against the movement SOP before it can be saved:
   - at least 3 vehicles, and a QRF (3 × S/D Cabin)
   - 1 jammer vehicle in every 3 (WB-300 only; one MP-300 allowed)
   - seats per vehicle; troops only in EAP vehicles
   - the convoy commander's rank for the convoy size, and a 2nd packet commander for more than 15 vehicles
   - an ambulance with every WRD convoy
   - departure before the cut-off (14:30 for an emergency QRF)
   - WRD and rearward convoys in 3 packets, each with its own commander and jammer cover
   - an LMG vehicle, and before moving: EME jammer test, dual comms, BPJs and helmets, drivers briefed
   - no movement on Fridays, one WRD a week, rearward movements on one day a week
   - for a rearward move: a police patrol, and seats for the leave party

   Movements outside a brigade's area go to Movement Control for **movement sanction** and join the operation once sanctioned. Both dashboards show movement statistics per day against jammer, EAP-vehicle and dog holdings.

   **Demo convoys, one per case.** The WRD day (Sat 6 Dec) has C3, C18, C19 and C20: through the Central Camp, bypassing it, and the far brigade's forced halt. C1 runs to plan. C2, C6, C10 and C12 are cancelled. C3 is the WRD (3 packets) and C10 the rearward move (police patrol, leave party). C2 and C6 were sanctioned by Movement Control. C9 shows overtaking and C11 a drop-off on the move. C13 has 18 vehicles in 2 packets with an MP-300. In C14 the BD clearance runs past 10:30. C15 is held past the cut-off and postponed. C16 is not closed by 16:00. C17 is an emergency medevac on a Friday. The sanction queue starts with one request waiting (Convoy 18) and one not sanctioned (Convoy 19).

7. **Control room (Movement Control and brigade dashboards).** Eight tabs, each with a "how to read" hint:
   - **Movements**: what moves each day. Convoys, people (crew plus leave party), leave party, vehicles, BD soldiers and pickets; each brigade's routes from base to destination; every convoy of the day; and the week day by day. It opens on the WRD day.
   - **WRD day**: every brigade's WRD on one timeline (BD, pre-move, the move, the Central Camp halt) against the SOP times, plus the leave tracker (W, W+1, W+2, W+3).
   - **Feasibility**: will each brigade close in daylight? Season, a shorter BD time and the camp halt change the verdict and the latest safe start.
   - **TCV what-if**: 10 against up to 15 troops per TCV: TCVs, jammer vehicles, packets, QRFs, column length and fuel.
   - **Compliance**: the 15 observations seen on the move, counted from GPS rules and gate checks, with a score per brigade and convoy commander; staff can log the rest.
   - **Readiness**: jammers, EAP vehicles and dogs held against what the WRD day needs.
   - **BD regime**: team categories with their drill, and every BD area on the planned routes.
   - **Gates & cameras**: the movement-control organisation, the Central Camp now, and the gate and camera log.

   Every convoy screen opens with **What is happening now**: the phase, the SOP rule in force, the next SOP milestone with a countdown and what to watch for. While the clock runs, **SOP guide**, **gate log** and **camera** notifications explain each step.

   **Client pack.** Real names and figures go in `assets/js/client-pack.js` (copy `client-pack.example.js`). The file is git- and Vercel-ignored and is loaded only when the simulator is opened from this computer (file:// or localhost), so the public site stays synthetic.

   The SOP figures live in `SOP_CFG` and `DEFAULT_RULES` at the top of `assets/js/sim.js`. The sanction deadlines and holdings there are placeholders: set them to your own figures.

### Key terms

| Term | Meaning |
|---|---|
| **BD team** | A brigade's bomb-disposal / route-clearance team (BD Team A–D). Clears one stretch of the route. |
| **BD transport** | The vehicle, or column of vehicles, that drops the teams at their areas and collects them afterwards. |
| **Picket** | **One soldier** posted beside the route, usually on high ground, to watch the road while the convoy passes. |
| **Safe point (SP)** | A group of picket posts close together on one team's stretch. |
| **Checkpoint (CP)** | A planned halt on the route. |
| **BD party category** | A, B+, B or C. Sets the team's make-up (searchers, scouts, dog handlers, ECM operator) and the threat zone it may work in. |
| **QRF** | Quick reaction force that moves with every convoy (3 × S/D Cabin). |
| **Jammer vehicle** | A vehicle fitted with a WB-300 (or one MP-300). The SOP needs 1 in every 3 vehicles; marked **J** on the map. |
| **Movement type** | Routine, WRD, Rearward or Emergency. Each type has its own SOP checks. |
| **SOP times** | BD and pickets clear by 10:30, no departure after 15:00 (QRF 14:30), movement closed by 16:00 in winter or 18:00 in summer (WRD 16:30), WRD ready in the WRD ground by 10:00. All can be changed in the planner. |
| **Packet** | A part of a WRD or rearward convoy (3 packets), or of a convoy of more than 15 vehicles (2). Each has its own commander and jammer cover. |
| **1st / 2nd commander** | The leading vehicle (1st) and the last vehicle (2nd) of the convoy. |

---

## Project structure

```
.
├── index.html              Page shell: header, page containers, loads the CSS and JS below
├── assets/
│   ├── favicon.svg
│   ├── css/
│   │   ├── map.css         Map view controls
│   │   ├── base.css        Base layout and components
│   │   └── movcon.css      Design system: header, login, dashboards, side panels, toasts
│   └── js/                 Loaded in this order (plain scripts sharing one global scope)
│       ├── world-data.js   Synthetic area of operations (settlements, bases, roads, rivers, peaks)
│       ├── gen.js          Terrain generation (heights, vegetation)
│       ├── map-engine.js   Offline map renderer: Map / Satellite / Terrain styles, 3D view, routing
│       ├── sim.js          Simulation engine: brigades, teams, convoys, BD transport, pickets, timeline
│       ├── app-base.js     Base screens: state, convoy screens, field terminals, planner, router, clock
│       ├── app-ui.js       UI layer: login, dashboards, speed control, notifications, panels, map drawing
│       ├── app-sop.js      Movement SOP layer: SOP checks, movement types, jammers, BD categories, sanction
│       ├── app-pitch.js    Control room: what-is-happening sign, SOP guide notifications, WRD day, feasibility, TCV what-if, compliance, readiness, BD regime, gates
│       └── client-pack.example.js  Template for the local-only client pack
├── vercel.json             Clean URLs and security headers
├── .vercelignore           Files Vercel should not upload
└── .gitignore
```

The scripts are classic scripts (not ES modules) and must keep the order above, because each file uses globals defined by the files before it. `app-ui.js` builds on `app-base.js`, and `app-sop.js` builds on `app-ui.js`, by wrapping their functions (`fn = (orig => function () { … })(fn)`), so make UI changes there.

---

## Notes and limits

- **No server, no database.** The simulation state lives in the browser tab. Reloading the page resets the operation; the sign-in is remembered for the tab.
- **Fonts** come from Google Fonts (IBM Plex Sans / Mono). Without internet access the page falls back to system fonts.
- **Maps** are drawn in the browser from the synthetic terrain, so no map tiles or API keys are needed.
- Tested in current Chrome and Edge. It also works at phone width, but the planner is best used on a laptop or desktop.
