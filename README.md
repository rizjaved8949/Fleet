# MOVCON — Convoy Planning & Monitoring (simulator)

A browser-based training simulator for planning and monitoring military convoys. Brigades plan convoys, send their BD (bomb-disposal / route-clearance) teams to clear the route, post pickets at safe points, release the convoy and report to a central Secretariat, which monitors every brigade in real time.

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
| Secretariat | `secretariat` | `demo123` | All brigades, all convoys, every team and picket |
| Brigade A (FALCON) | `bde.a` | `demo123` | Brigade A only |
| Brigade B (HAWK) | `bde.b` | `demo123` | Brigade B only |
| Brigade C (OWL) | `bde.c` | `demo123` | Brigade C only |
| Brigade D (RAVEN) | `bde.d` | `demo123` | Brigade D only |

The login screen fills in these credentials for you.

---

## How to use it

1. **Sign in** as the Secretariat or as a brigade.
2. Press **Play** in the top bar. At **1×**, a full convoy operation takes about **17 minutes**. Use **2×, 3×, 5×, 10× or 25×** to run it faster, click the timeline bar to jump to a moment, or press the **space bar** to play and pause.
3. Watch it unfold on the map and in the live feed:
   - **BD transport:** all BD teams leave the base together. The transport drives along the route and drops each team at the start of its area.
   - **Clearance:** each team clears its stretch on foot. When it reaches a picket post, it drops that **soldier** off at the road, and the soldier walks up to the post.
   - **Release:** when the route is cleared and the pickets are in position, the brigade releases the convoy, which moves from checkpoint to checkpoint.
   - **Return:** the transport collects every team on the way back. The pickets stay in place until the convoy has passed, and are then collected.
4. **Brigade users** confirm field reports, mark team and picket steps, release the convoy and send updates to the Secretariat. **Secretariat users** monitor every brigade and acknowledge red alerts.
5. **Plan a new convoy** from a dashboard. You set the route, checkpoints, BD team areas and how the teams travel. Pickets can be placed automatically every 100 m, 200 m, 500 m, 1 km and so on, and you choose the soldier for each post. Then you set the vehicles and the alert rules.

### Key terms

| Term | Meaning |
|---|---|
| **BD team** | A brigade's bomb-disposal / route-clearance team (BD Team A–D). Clears one stretch of the route. |
| **BD transport** | The vehicle, or column of vehicles, that drops the teams at their areas and collects them afterwards. |
| **Picket** | **One soldier** posted beside the route, usually on high ground, to watch the road while the convoy passes. |
| **Safe point (SP)** | A group of picket posts close together on one team's stretch. |
| **Checkpoint (CP)** | A planned halt on the route. |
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
│       └── app-ui.js       UI layer: login, dashboards, speed control, notifications, panels, map drawing
├── vercel.json             Clean URLs and security headers
├── .vercelignore           Files Vercel should not upload
└── .gitignore
```

The scripts are classic scripts (not ES modules) and must keep the order above, because each file uses globals defined by the files before it. `app-ui.js` builds on `app-base.js` by wrapping its functions (`fn = (orig => function () { … })(fn)`), so make UI changes there.

---

## Notes and limits

- **No server, no database.** The simulation state lives in the browser tab. Reloading the page resets the operation; the sign-in is remembered for the tab.
- **Fonts** come from Google Fonts (IBM Plex Sans / Mono). Without internet access the page falls back to system fonts.
- **Maps** are drawn in the browser from the synthetic terrain, so no map tiles or API keys are needed.
- Tested in current Chrome and Edge. It also works at phone width, but the planner is best used on a laptop or desktop.
