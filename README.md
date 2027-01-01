# Harbor Heat '86

A low-poly **1980s harbor crime town** co-op sandbox set in Harbor City, built for a small community of **<8 friends** (2–3 online at once), powered by Three.js + TypeScript + Vite.

> **Internal Motto: *"Play Your Way"***
> Haul freight, drive night-cab, fish the docks, breed rats, run money printers and fronts, fly a smuggler bush plane to offshore islands, or pull off armed robberies and bridge escapes. Each hustle can pay its own way. Team up with friends or run it solo.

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

The base URL loads Harbor City, the game's map (see [`docs/MAP_SPEC.md`](docs/MAP_SPEC.md)). To test two players on one computer, open a second tab with `?bay=2` so each player has a separate save. Tabs share the town over BroadcastChannel. Opening the same save in another tab prompts a handoff.

**Play with friends:** `npm run crew` serves the built game and one persistent shared Harbor City from a single address, with a crew code to get in (shared loot, heists, police, gunfire, passenger riding, and disk saves). See [`server/README.md`](server/README.md).

Solo play starts with 15 civilian cars. Use `?traffic=0` to turn them off or choose `?traffic=5`, `?traffic=15` or `?traffic=25`. The default fleet pauses when another tab joins and stays off in named rooms and WebSocket sessions. Explicit counts in shared sessions are for host-only testing.

### Verification Commands (Run Before Opening a PR)

```bash
npm run typecheck       # TypeScript strict check
npm run verify:spatial  # Automated 3D map, ramp, bridge & clearance invariants (must be 0 errors)
npm run build           # Production Vite bundle
npm run test:scenarios -- fence  # Headless gameplay scenarios with "fence" in their name (GitHub runs all of them on every PR)
```

---

## A night in Harbor City

| Take the wheel | Pick your next stop |
|---|---|
| ![Sedan on the street with speed and GPS in the lower right](https://gist.githubusercontent.com/a1ex-w/cbe44569a436626ad1b76e57d4e128db/raw/aee459bd53584206ff9b9c4f6cb45bcc4c315daf/neon-grid-gps_after-car.jpg) | ![Harbor City street map with the destination directory](https://gist.githubusercontent.com/a1ex-w/cbe44569a436626ad1b76e57d4e128db/raw/aee459bd53584206ff9b9c4f6cb45bcc4c315daf/neon-grid-gps_after-surface.jpg) |

Press **M** to search for a fishing pier or the next job. Pin a destination, close the map and follow the route on your dashboard.

## Project Status

We are in **Milestone 1** of the 3-milestone roadmap. The legacy Sub Rosa / MMO code is gone, and the game is one unified Harbor Heat '86 sandbox.

### Playable now
- **World & Navigation:** Harbor City (Outskirts hideout bays, Harbor Canal with 3 lockdown bridges + canal stunt crossing, City Core, underground tunnels with 5 exits, offshore islands, Credit Tower OTIS elevators, 1980s day/night cycle & nighttime curfew), Neon Grid GPS minimap (`[M]` full-city map with search & tunnel layer) + compass bar.
- **Legit Work:** Manual Freight (6 cargo types, physical cargo weight & Bayline box truck), Taxi / Night-Cab (Commuter, Rowdy & Wanted fares), AI Fleet vans, Dockside Fishing (real-time 5-move fish fights), Community-Service Recycling.
- **Hideout & Economy:** Placeable Hideout items (Laptop storefront + Chrome Alley dead-drop parcels, Bed, Cash Stash, Tool Locker, Key Rack, Fleet Screen, Money Printers, Power Coolers, Rat Ranching pens), Front Business laundering, Loan Shark Debt, Exposure & Raids, Moving Day & Tier 3 Hidden Rooms.
- **Street Crime, Smuggling & Heists:** Burner-Phone Street Orders & illegal Organ Runs, Chop Shop car theft with working lift, Bush Plane & Speedboat offshore smuggling with parachute air-drops, 16 Quick Stop stick-ups, Harbor Gem Exchange co-op robbery (randomized alarms, guards, display cases, thermal vault drill with jams), SynChem Lab scouting, and Big Score vaults with first-person gunplay, suspicion Search Zones, and tunnel/bridge escapes.
- **Co-Op & Vehicles:** Persistent crew server (`npm run crew`), passenger riding in cars/boats/planes, synced 1980s car radio, 9 road vehicles + speedboat + bush plane.

### In progress — pick one up!
Look for open issues before you start and comment so two people don't build the same thing.

| Area | Issue |
|---|---|
| Smuggler hazards wiring (`smuggleHazards.ts` → radar, Coast Guard, deposits & escrow) | [#6](https://github.com/fishcrew-86/harbor-heat-86/issues/6) |
| Harbor Credit Bank Big Score & 3-Ring Social Zones | [#594](https://github.com/fishcrew-86/harbor-heat-86/issues/594) |
| Full 5-level police heat ladder, helicopter & hospital | [#47](https://github.com/fishcrew-86/harbor-heat-86/issues/47) |
| Motor Town-style Town Supply Boosts & Freight Return-Load Chains | [#732](https://github.com/fishcrew-86/harbor-heat-86/issues/732) |
| Co-Op Freight & Smuggling: shared loading, passenger dropper & split payouts | [#733](https://github.com/fishcrew-86/harbor-heat-86/issues/733) |
| Tactile Skill Atoms, live Freight/Taxi feedback & fair-failure guardrails | [#734](https://github.com/fishcrew-86/harbor-heat-86/issues/734) |
| Economy proposal: Dirty vs. Clean cash & casino laundering | [#729](https://github.com/fishcrew-86/harbor-heat-86/issues/729) |
| Garbage collection truck & recycling plant | [#725](https://github.com/fishcrew-86/harbor-heat-86/issues/725) |
| Hideout Notoriety Corkboard & reactive car radio dispatch stings | [#735](https://github.com/fishcrew-86/harbor-heat-86/issues/735) |

Later-milestone ideas live in [`docs/ROADMAP.md`](docs/ROADMAP.md).

### How to help
1. Read [`AGENTS.md`](AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md).
2. Branch off `main` (`feat/<short-name>`); never push straight to `main`.
3. Before opening a PR, run `npm run typecheck`, `npm run verify:spatial` (0 errors), `npm run build` and the scenarios for what you changed. GitHub runs every scenario on the PR.
4. Use `npm run look` / `npm run record -- freight` to capture screenshots or video for your PR.

---

## Documentation for Friends & AI Agents

If you (or your AI coding agent) are jumping in to contribute, start here:

1. **[AGENTS.md](./AGENTS.md)** — Mandatory agent handbook, hard rules, and codebase map.
2. **[docs/DESIGN_DECISIONS.md](./docs/DESIGN_DECISIONS.md)** — Every design decision (ADR-001 onward, Locked or Proposed).
3. **[docs/ROADMAP.md](./docs/ROADMAP.md)** — The 3 Playable Milestones with task checklists.
4. **[CONTRIBUTING.md](./CONTRIBUTING.md)** — Branching & Pull Request workflow (`main` requires PRs + passing CI).
5. **[docs/AGENT_PLAYTEST.md](./docs/AGENT_PLAYTEST.md)** — Headless agent harness, scenario tests, and Look & Listen captures.
6. **[server/README.md](./server/README.md)** — Hosting and joining the persistent crew server.

---

## Core Controls

| Key / Input | Action |
|---|---|
| `W A S D` | Move on foot / Drive |
| `Mouse` | Look / Aim (click canvas for pointer lock on foot) |
| `E` | Get in or out as driver or passenger, open item & counter screens (`E` again runs main action), trunk load/unload, pick up, heists, fishing, chop shop, recycling |
| `X` *(hold)* | Mask up |
| `1`–`3` | Quick-bar slots (weapons & tools) |
| `G` | Drop / toss held item, or air-drop a smuggling crate mid-flight |
| `R` | Reload on foot / recover vehicle at Heat 0 |
| `Q` | Toggle suppressor |
| `,` / `.` | Tune car radio |
| `P` | Open Burner-Deck Phone (jobs, orders, cab, deliveries) |
| `M` | Toggle the full-city Neon Grid GPS map (search, tunnel layer, click to pin, right-click to clear) |
| `C` | Switch camera in a vehicle (on foot is first person) |
| `Enter` | Crew chat: type a short line to friends in town |
| `Y` | Ping where you look for friends, then `1` Here, `2` Danger, `3` Need a ride |
| `Shift` | Sprint on foot |
| `Space` | Jump / Handbrake |
| `H` | Controls help |
| `Esc` | Close what is open; with nothing open, the Pause & Settings menu |
