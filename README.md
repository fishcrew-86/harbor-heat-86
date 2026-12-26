# Harbor Heat '86

A low-poly **1980s harbor crime town** co-op sandbox set in Harbor City, built for a small community of **<8 friends** (2–3 online at once), powered by Three.js + TypeScript + Vite.

> **Internal Motto: *"Play Your Way"***
> Raise exotic aquaculture fish, breed indoor hydroponic genetics, purify cyber-stims, fly an arcade smuggler plane to offshore barges, run a shady trading card & appraisal shop, haul legit freight, or pull off armed bank heists and bridge escapes — with zero FOMO and zero forced dependencies.

---

## Play It Now (Windows, One Click)

1. Install [Node.js](https://nodejs.org) (LTS) once.
2. Download this repo (green **Code** button > **Download ZIP**, then unzip) or `git clone` it.
3. Double-click **`launch-harbor-heat.cmd`**.

The first launch installs dependencies (about a minute). Every launch builds the latest code and opens the game in your browser at `http://127.0.0.1:4175/`. Close the launcher window to stop the game. Press **[H]** in game for controls.

On macOS/Linux: `npm install && npx vite build && node launch-server.mjs`.

---

## Quick Start (Developers)

```bash
npm install
npm run dev
```

The base URL loads Harbor City, the game's map (see [`docs/MAP_SPEC.md`](docs/MAP_SPEC.md)). To test two players on one computer, open a second tab with `?bay=2`: tabs talk over `BroadcastChannel`, and each bay has its own save, so without it both tabs play (and overwrite) the same career. `?ws=ws://your-relay:port` connects through a WebSocket relay that passes every message on to the others. The repo has no relay yet (#25).

**Play with friends:** `npm run crew` serves the game and a shared town from one address, with a crew code to get in. See [`server/README.md`](server/README.md).

Solo play starts with 15 civilian cars. Use `?traffic=0` to turn them off or choose `?traffic=5`, `?traffic=15` or `?traffic=25`. The default fleet pauses when another tab joins and stays off in named rooms and WebSocket sessions. Explicit counts in shared sessions are for host-only testing.

### Verification Commands (Run Before Opening a PR)

```bash
npm run typecheck       # TypeScript strict check
npm run verify:spatial  # Automated 3D map, ramp, bridge & clearance invariants (must be 0 errors)
npm run build           # Production Vite bundle
npm run test:scenarios  # Headless gameplay scenarios (all must pass)
```

---

## Project Status

We are in **Milestone 1** of the 3-milestone roadmap. The legacy Sub Rosa / MMO code is gone, and the game is one unified Harbor Heat sandbox. Right now we are **fixing and polishing what is already in the game** before adding new features.

### Playable now
Two-zone bay map (Outskirts garage bays, harbor canal, 3 exit bridges with green/red gantries, canal stunt crossing, parking garage to rooftop sky-ramp), walkable interiors, a 1980s day/night cycle, Burner Phone `[P]`, item screens `[E]` (laptop, Tool Locker, Fronts, Bank and more), corner GPS minimap (`[M]` full-city map) + compass bar, and these jobs: freight (van + trunk loading), City Hall community-service litter pickup, night-cab, chop shop, 4 tiered heists, the Fence, police heat and bridge roadblocks, rival gangs, Clean/Dirty cash with rent and Loan Shark Debt, and local room sync. You start with a sedan. Smuggling is disabled for now. District, gang and debt names are placeholders.

### In progress — pick one up!
Look for the **`help wanted`** label. Comment on an issue before you start so two people don't build the same thing.

| Area | Issue |
|---|---|
| Visual pass: context-driven 1980s HUD | [#29](https://github.com/Dudeltron14/harbor-heat-86/issues/29) |
| Visual pass: camera framing & occlusion | [#30](https://github.com/Dudeltron14/harbor-heat-86/issues/30) |
| Visual pass: speed feel, cargo & payout feedback | [#31](https://github.com/Dudeltron14/harbor-heat-86/issues/31) |
| Visual pass: distinct 1980s vehicle models | [#32](https://github.com/Dudeltron14/harbor-heat-86/issues/32) |
| Visual pass: street set dressing & pedestrians | [#33](https://github.com/Dudeltron14/harbor-heat-86/issues/33) |
| Freight balance, tuning & job variety | [#27](https://github.com/Dudeltron14/harbor-heat-86/issues/27) |
| Heist system | [#20](https://github.com/Dudeltron14/harbor-heat-86/issues/20) |
| Money washing & fronts (replaces burner-phone wash) | [#21](https://github.com/Dudeltron14/harbor-heat-86/issues/21) |
| AI fleet (and smuggling later) | [#22](https://github.com/Dudeltron14/harbor-heat-86/issues/22) |
| Rooftop & mezzanine stashes | [#23](https://github.com/Dudeltron14/harbor-heat-86/issues/23) |
| Hideout cyber bench | [#24](https://github.com/Dudeltron14/harbor-heat-86/issues/24) |
| Multiplayer (2–3 friends online) | [#25](https://github.com/Dudeltron14/harbor-heat-86/issues/25) |
| Taxi mode: medallion, AI travelers, GPS fares | [#26](https://github.com/Dudeltron14/harbor-heat-86/issues/26) |

Also open: the corner GPS minimap (ADR-011, its own PR) and locking ADR-012 (1980s style + name). Later-milestone ideas live in [`docs/ROADMAP.md`](docs/ROADMAP.md) and wait until the list above is done.

### How to help
1. Read [`AGENTS.md`](AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md).
2. Branch off `main` (`feat/<short-name>`); never push straight to `main`.
3. Before opening a PR, run `npm run typecheck`, `npm run verify:spatial` (0 errors), `npm run build` and `npm run test:scenarios`.
4. Use `npm run look` / `npm run record -- freight` to capture screenshots or video for your PR.

---

## Documentation for Friends & AI Agents

If you (or your AI coding agent) are jumping in to contribute, start here:

1. **[AGENTS.md](./AGENTS.md)** — Mandatory agent handbook, hard rules, and codebase map.
2. **[docs/DESIGN_DECISIONS.md](./docs/DESIGN_DECISIONS.md)** — Every design decision (ADR-001 onward, Locked or Proposed).
3. **[docs/ROADMAP.md](./docs/ROADMAP.md)** — The 3 Playable Milestones with task checklists.
4. **[CONTRIBUTING.md](./CONTRIBUTING.md)** — Branching & Pull Request workflow (`main` requires PRs + passing CI).

---

## Core Controls

| Key / Input | Action |
|---|---|
| `W A S D` | Move on foot / Drive |
| `Mouse` | Look / Aim (click canvas for pointer lock on foot) |
| `E` | Enter / exit vehicle, and interact: rear trunk load/unload, pick up, heists, chop shop, recycling. At a usable item or counter it opens that item's screen; `E` again does the main action, `Esc` closes it |
| `G` | Drop / toss held item |
| `Esc` | Close what is open; with nothing open, the menu: settings and the full list of controls |
| `M` | Toggle the full-city GPS map (scroll to zoom at the pointer, click to pin, right-click to clear). Throttle, steering, and handbrake still work while driving with the map open. |
| `P` | Open Burner-Deck Phone (jobs, orders, cab, deliveries) |
| `C` | Cycle camera (Chase / Driver / FPS Interior) |
| `Shift` | Sprint / Boost |
| `Space` | Jump / Handbrake |
