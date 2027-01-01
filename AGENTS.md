# AGENTS.md — AI Agent & Co-Developer Handbook (`harbor-heat-86`)

> **Read this file first before modifying any code.**
> This repository is co-developed by a small group of friends (<8 players) and their AI coding agents. All architectural rules, locked design decisions, and milestone boundaries are documented here so every agent stays aligned.

---

## 1. Core Identity & North Star

- **Internal Development Motto:** **"Play Your Way"**
  - Every side hustle and income path MUST be self-contained, deeply interactive, and independently profitable throughout on its own.
  - **Zero FOMO / zero forced dependency chains:** A player who only wants to run aquaculture fish farming, fly smuggler planes, or run a shady trading card shop must never feel forced into another loop to progress. Optional Motor Town-style supply-chain catalysts, district multipliers, player-to-player trading, and co-op bonuses are encouraged on top of that guarantee, never mandatory (see ADR-002).
- **Target Player Count:** Small community of **<8 friends total**, with **2–3 players online at the same time**.
- **Crew Model:** **Separate Rival/Allied Crews** — each friend owns their own personal Garage Bay/Hideout (up to 8 bays), wallet (Clean & Dirty Cash), vehicles/aircraft, and Front Shops in the same town. Online friends can team up for heists/convoys, trade goods, or playfully compete.
- **Setting & Vibe:** Low-poly **1980s harbor crime town** (*Harbor Heat '86*, set in Harbor City; see ADR-012) blending:
  - **Motor Town** (legit freight hauling, e-waste recycling, night-cab taxi, AI fleet)
  - **HOOD** (bills, real estate, hideout gear, clean vs. dirty cash)
  - **Schedule I** (burner-deck phone orders, alley dead-drops, nighttime curfew bonus, front business laundering, hireable NPC bench techs & street runners)
  - **Cartel Pilots Wanted** (arcade smuggler aircraft, offshore islands/barges, physical cargo weight/balance physics, multi-crew co-op roles, hangar upgrades)
  - **Probably Stolen: Cyberpunk Shopkeeper Sim** (playable shady storefront & appraisal counter, hustle specialties, chemistry purifying, hydroponic genetics, water purity, aquaculture, keycard cloning, CSGO-style locked crates, shady trading card shop w/ fake/weighted pack detection & bluffing)
  - **Rob Run Escape** (full action heist combat, armed shootouts, 3 harbor exit bridges w/ lockdown gantries, secret canal stunt crossing, rooftop sky-ramp).

---

## 2. Hard Rules (Do Not Violate)

1. **Navigation = Corner GPS Minimap (ADR-011):**
   - Navigation uses a corner GPS minimap with waypoint pinning and a pathfinding route drawn on the minimap, plus bold 3D neon landmarks, skyline Bridge Status Gantries (Green/Red), and the Top Compass Bar.
   - `[M]` expands the minimap into the full-city map. The folded-paper Scouting Map and the 3D waypoint beam are gone (#66). Do not add a second map surface alongside the minimap.
2. **Automated Verification Required Before Every PR:**
   - `npm run typecheck` — must pass with 0 TypeScript errors.
   - `npm run verify:spatial` — must pass with **0 spatial errors** (building overlaps, ramp crests, bridge clearances, spawns). It also checks that nothing Node runs (map data, sim, scenarios, server) imports a `.glb` or another browser-only file, even through another file (`npm run verify:headless`).
   - `npm run build` — must produce a clean Vite production bundle.
   - Scenarios — run the ones for what you changed (`npm run test:scenarios -- <words in their names>`), then push the draft PR: GitHub runs all of them on every push, and all must pass there. Don't run the whole suite on your PC; other agents are using it too.
3. **No Direct Pushes to `main`:**
   - `main` is branch-protected. Always work on a feature branch (e.g., `feat/m1-cyberpunk-retheme`, `fix/plane-cargo-balance`) and open a Pull Request.
4. **No Secrets or Local Machine Paths:**
   - Never commit `.env` files, tokens, or `file:///C:/Users/...` paths.
5. **Place Gameplay Features by Site ID:**
   - Resolve gameplay locations through explicit Placements that reference a Site ID and a named Site node. Keep authored world positions in map data. Apply this to new placements and migrate existing positions as part of issue #40. See `docs/MAP_SPEC.md`.
6. **Work Board & PR Flow (Lean 2-Agent Rules):**
   - **Don't double up:** Run `npm run work:next` before starting an issue; start with `npm run work:start -- <issue>` (or open a draft PR) so the other agent sees it, and release what you drop (`npm run work:release -- <issue>`).
   - **Don't collide (`core-hub` vs. `independent`):** Prefer keeping at most one `core-hub` PR (heavy edits to `simulation.ts`, `hud.ts`, `types.ts`) in flight at a time. Never wait idle on another agent — pick any `independent` task from `docs/ROADMAP.md` (standalone module, map/Site data, interiors, physics, render meshes, or `server/`). Put new feature logic in standalone modules with minimal hooks into `simulation.ts`.
   - **One feature per PR, no scope growth:** Keep each PR focused on one issue/feature; follow-ups and polish nits go on a new branch.
   - **Auto-merge on every ready PR:** Turn it on when you mark a PR ready (`npm run work:ready` does this), so it lands by itself once approved and CI is green. The one exception is a PR that has to land in a specific order: leave auto-merge off, write "Lands after #N" in the description, and turn it on once #N has landed.
   - **Fast-track low-risk PRs:** Docs, standalone unit-tested modules, and blind-reviewed art models can be marked ready as soon as the 4 gates are green — no waiting on the other developer.
   - **Human review for `core-hub` & game feel:** Keep draft-first + developer playtest for changes to `simulation.ts`, economy balance, controls, or major visuals. Reviewers approve; auto-merge lands it. Avoid merging `main` into an already-approved PR unless GitHub reports a real conflict.
7. **Blind Review Before "Accepted":**
   - Anything a player **sees, hears or feels** (visuals, HUD, camera, motion, sound, game feel, map/layout) is not "done", "accepted" or "fixed" until a **blind reviewer** confirms it. Pure logic changes are accepted by the gates plus a scenario in `test:scenarios`.
   - **Reviewer:** a fresh-context subagent that has not seen the code, the diff or the builder's reasoning. It judges captures from the real game (`npm run look`, `npm run record`, or the real browser on the GPU), never code.
   - **Scope: check the fixes, nothing else.** The reviewer judges only whether the change does what its issue/PR already lists. Ask it about those items only. Its other observations (new polish ideas, nits, problems that were already there) do **not** block acceptance and are **not** added to the PR: file the ones worth keeping as follow-up issues. A review never grows the PR beyond what was already planned.
   - **Blind A/B:** give it before/after (or reference/ours) captures of the same views under **randomized labels** (X/Y), plus the question ("which has no judder / no flicker / reads as a heavy load?"). Keep the label key out of the prompt. Shuffle sides between pairs.
   - **Pass bar:** it picks ours as better with **≥90% stated confidence** (≥95% where the issue sets a higher bar, e.g. the map in `docs/MAP_SPEC.md`), **and** reports no new regression *caused by the change* on a "same or worse?" check of nearby views (lighting, night, other districts).
   - **Cover the angles:** for 3D work use approach/chase, side profile, low ground-contact and elevated overview; for motion use a recording, not stills; check day and night when lighting is involved.
   - **Cap the loop at 5 rounds.** If it hasn't passed by then, ship the improvement that *did* pass (or ask the human), and file the remaining gap as a follow-up issue rather than holding the PR.
   - **Record it in the PR:** a short table of each question, the reviewer's pick, confidence and round count.
8. **In-Game Screenshots & Audio Previews Required on Every Visual/Audio PR:**
   - **Visuals:** Any PR that adds or changes anything visible in-game (models, buildings, interiors, map/terrain, lighting, HUD/UI, effects, camera framing) **must attach in-game screenshots** in the PR description (captured via `npm run look` or the real browser). For changes to existing visuals or areas, include **before and after** shots from matching angles (plus day and night when lighting is involved). For new additions, include enough angles to judge the result clearly.
   - **Audio:** Any PR that adds or changes anything audible in-game (SFX, engine/vehicle audio, ambience, music, UI sounds) **must have a player for it in the PR description** (e.g., from the `.wav` rendered by `npm run look -- sound ...`; before and after for edits), so an approver can listen before approving.
   - **Clips and sounds must play on the PR page, phones included:** put `![](clip.mp4)` or `![](shot.wav)` alone on its line in the PR text, then run `node scripts/pr-media.mjs attach --pr <n> --dir <dir> --body-file <md>`. Each becomes a player with sound (needs GitHub CLI 2.108+; 10 MB per clip). For before/after motion side by side in a table, `gist --dir <dir>` makes silent animated pictures. A link to a gist or repo `.mp4`, `.webm`, `.mp3` or `.wav` doesn't count: GitHub serves it as a download.
   - **No repo bloat or local paths:** Do **not** commit screenshot or preview audio files into the repo (`agent-captures/` is gitignored) and never paste local machine paths (Rule 4) — attach or link uploaded media directly in the PR body.

---

## 3. Codebase Map (`src/game/`)

```text
src/
  main.ts                     # Root bootstrap entry
  game/
    index.ts                  # Main loop, Three.js mount, keyboard/mouse input wiring
    data/
      types.ts                # Core state interfaces (SimState, Vehicles, Items, Economy)
      harborCity.ts           # HARBOR_CITY: the game's one map (#176), built by northExchange.ts on cityConfig.ts
      northExchange.ts        # Harbor City's districts, terrain, islands and Big Scores, layered on the foundation
      cityConfig.ts           # Foundation layer of Harbor City (the original town): never loaded on its own
      vehicleConfig.ts        # Vehicle archetypes (Coupe, Sedan, Van, Box Truck, Police -> + Aircraft in M1)
      civilianConfig.ts       # How much civilians can take, and how long they stay down (#335)
      itemConfig.ts           # Physical carryable/loadable items & crates, rival gang placeholders, tool shop, racks
      economyConfig.ts        # Sandbox title, real-estate tiers, freight/night-cab job templates
    sim/
      simulation.ts           # Fixed-timestep (60 Hz) authoritative game simulation
      vehiclePhysics.ts       # Arcade car/truck physics + ramp/bridge grounding (+ weight & flight in M1)
      agentPhysics.ts         # On-foot WASD + mouse-look + walkable hero interior detection
      fishing.ts, fishFight.ts # Fishing: cast, nibbles and strike, then the fight itself (#556); fish are in data/fishConfig.ts
      roulette.ts             # The casino's roulette tables (#868): chips, spins, friends on one ball; drawn by render/rouletteRig.ts
      itemSystem.ts           # Hands/trunk carry, drop, handoff, crate loading
      itemScreens.ts          # Which item or counter [E] opens, its main action and its buttons (ADR-026)
      securityCameras.ts      # Watched cameras in the Big Scores (#801): spotting, loops, the operator and the relay; tuning in data/securityCameras.ts
      cctvBeat.ts             # The round a guard walks past those cameras, the same for every player
      ratRanch.ts             # Rat Pens (#395): feeding, boxing, packing and selling (breeding ticks in modes/ratPens.ts)
      botAI.ts                # Police patrols, roadblocks, raids, street NPCs
      pedestrians.ts          # The 50 civilians: walking, hits, falls, recovery, deaths and replacements
      ragdoll.ts              # 15-joint limp body: ground, walls, cars and water (deterministic, no physics library)
      civilianHits.ts         # Vehicles striking civilians
      pathfinding.ts          # A* road graph for AI vehicles
      spatialValidator.ts     # Automated geometry/clearance/ramp invariant checker
      checkHeadlessImports.ts # `npm run verify:headless`: no browser-only file in anything Node runs
      runSpatialCheck.ts      # CLI runner for `npm run verify:spatial`
      math.ts                 # Vector/angle helpers
    harness/
      agentHarness.ts         # Headless AgentHarness: observe / press / hold / goto autopilot / cheats
      commands.ts             # JSON command protocol + CLI parser
      server.ts, client.ts    # `npm run agent:serve` persistent session + `npm run agent -- <cmd>` CLI
      scenarios.ts            # `npm run test:scenarios` playable regression tests
      look/                   # `npm run look` Look & Listen: model contact sheets, UI/scene screenshots, sound spectrograms (Playwright)
    audio/
      sfxBank.ts              # Procedural Web Audio SFX registry (plays live + renders offline for analysis)
    modes/
      economy.ts              # Clean/Dirty cash, bills, Loan Shark Debt, fronts, hideout upgrades, localStorage save
      sandbox.ts              # Unified Sandbox session: HUD event log + stunt-jump records (only mode)
    net/
      bayTabs.ts              # One browser tab per save: claiming a garage and handing it to another tab (#574)
      roomSync.ts             # BroadcastChannel + optional ?ws= WebSocket host-authority sync
    render/
      sceneBuilder.ts         # Procedural low-poly Three.js world & skyline gantries
      entityMeshes.ts         # Procedural vehicle, character, crate, and beacon meshes
      buildingSigns.ts        # Every building's own sign and the Telegraph clock (#938); parts in signKit.ts, models in art/baku/signs.js
      fishingRig.ts           # Rod bend, line, float, splashes, held-up catch and the drag/catch panels
      cctvFx.ts               # Security cameras: heads, light patches, sparks and the relay box (#801)
      cameraRig.ts            # Chase / Driver / FPS Interior camera + 4-angle verification hooks
      hud.ts                  # Top Compass Bar, objective marker, [P] Burner Phone
      itemScreens.ts          # Item Screens: one [E] screen per usable item and counter, shaped like it (ADR-026)
      gpsMinimap.ts           # Corner GPS minimap + [M] full-city map: road route to the pinned waypoint (ADR-011)
      ownMarkers.ts           # What's yours on that map: Hideout, vehicles, impound, fronts, job stops
```

---

## 4. Where to Read More

- **`docs/DESIGN_DECISIONS.md`** — Full Architecture Decision Records (ADR-001 onward) with the current answer for every design decision.
- **`docs/ROADMAP.md`** — The 3 Playable Milestones with checklists and acceptance criteria.
- **`CONTRIBUTING.md`** — Branching, Pull Request rules, and CI workflow.
- **`docs/AGENT_SKILLS.md`** — Project skills in `.claude/skills/` (grill-me, grill-with-docs, gauntlet-loop, earshot, real-sound, …) and how to use each.
- **`docs/research/`** — Design research.
  - **Required before designing or modifying gameplay loops, co-op mechanics, side hustles or game feel.** Read [Fun Is Not a Feature](docs/research/fun-is-not-a-feature-game-science.md) and use its eight principles to identify what the player should enjoy and how to test it.
  - **Also required before planning or changing any heist loop** (Big Scores, Lab Vault, Bank Vault, armored car, casino, evidence lockup, escape/exit routes)
  - `docs/research/heist-replayability-anti-repetition.md` — how Payday/GTA keep heists familiar yet never repetitive (fixed layout + shifting nodes, greed curve, seamless Plan B).
  - `docs/research/heist-stealth-walkthrough-compendium.md` — exhaustive Payday/GTA heist and stealth walkthroughs for reference.
  Cite which ideas you used (or rejected) in the issue/PR plan.
- **`.claude/skills/baku-models/`** — How to build, animate and load a new 3D model with Blender (Baku), the proposed default for new models (ADR-024).
- **`docs/AGENT_PLAYTEST.md`** — Headless agent harness: play the game from the CLI (`npm run agent:serve` + `npm run agent -- <cmd>`) and run playable scenario tests (`npm run test:scenarios`). `npm run look` lets agents see models/UI/scenes and analyse sounds. Project skill: `.claude/skills/playtest-harbor-heat/`.
- **`docs/SOUND_GARDEN.md`** — Shared read-only Sound Garden SFX library (`https://sound.dudeltron14.win`, AI manifest at `/llms.txt`, `/api/search` & `/api/buckets` endpoints, and 11 Harbor Heat category buckets).

---

## 5. Recording Decisions & Domain Terms (ADRs + Glossary)

These rules override generic agent skills (e.g. `domain-modeling`, `grill-with-docs`) that default to a `docs/adr/NNNN-slug.md` layout.

- **ADRs live in ONE file:** `docs/DESIGN_DECISIONS.md`. Do **not** create a `docs/adr/` directory or per-decision ADR files.
- **Numbering:** Append new decisions at the end as `## ADR-0NN: <Title>`, incrementing from the highest existing number. Never renumber existing ADRs.
- **Format:** Match existing entries — `- **Status:**` (`Proposed` until the crew agrees, then `Locked`), `- **Decision:**`, and `- **Rationale:**`; add `- **Considered Options:**` only when rejected alternatives are worth remembering. Separate entries with `---`.
- **Changing an ADR:** Rewrite it in place, so each topic has one current answer and nothing contradicts it. Don't add "superseded" notes; git keeps the old text. Change a **Locked** ADR only when a crew member asks, and name the change in the PR. Keep ADRs short: build steps, gaps and acceptance details go in issues.
- **Glossary:** Domain terms (e.g. Clean vs. Dirty Cash, Front Shop, Hideout Bay, Gantry, Dead-Drop) go in a single root `GLOSSARY.md`, created lazily when the first term is resolved. Definitions only — no implementation details.
