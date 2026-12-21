# AGENTS.md — AI Agent & Co-Developer Handbook (`harbor-heat-86`)

> **Read this file first before modifying any code.**
> This repository is co-developed by a small group of friends (<8 players) and their AI coding agents. All architectural rules, locked design decisions, and milestone boundaries are documented here so every agent stays aligned.

---

## 1. Core Identity & North Star

- **Internal Development Motto:** **"Play Your Way"**
  - Every side hustle and income path MUST be self-contained, deeply interactive, and profitable on its own.
  - **Zero FOMO / zero forced dependency chains:** A player who only wants to run aquaculture fish farming, fly smuggler planes, or run a shady trading card shop must never feel forced into another loop to progress. Optional player-to-player trading and co-op bonuses are encouraged, never mandatory.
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
   - `npm run verify:spatial` — must pass with **0 spatial errors** (building overlaps, ramp crests, bridge clearances, spawns).
   - `npm run build` — must produce a clean Vite production bundle.
   - `npm run test:scenarios` — headless gameplay scenarios must all pass.
3. **No Direct Pushes to `main`:**
   - `main` is branch-protected. Always work on a feature branch (e.g., `feat/m1-cyberpunk-retheme`, `fix/plane-cargo-balance`) and open a Pull Request.
4. **No Secrets or Local Machine Paths:**
   - Never commit `.env` files, tokens, or `file:///C:/Users/...` paths.
5. **Place Gameplay Features by Site ID:**
   - Resolve gameplay locations through explicit Placements that reference a Site ID and a named Site node. Keep authored world positions in map data. Apply this to new placements and migrate existing positions as part of issue #40. See `docs/MAP_SPEC.md`.
6. **Work Board & PR Flow (one issue, one PR, nobody doubles up):**
   - **Before any new work, run `npm run work:next`.** It prints what is in progress (draft PRs), what is ready for review, what is claimed, and what is free. Pick only from **AVAILABLE**. Review the **READY FOR REVIEW** PRs first, so `main` keeps moving.
   - **Start with `npm run work:start -- <issue>`** (add `--fix` for a bug, `--worktree <dir>` to keep your current checkout). It refuses an issue someone else holds, then assigns it to you, branches from `main` and opens a **draft** PR that `Closes #<issue>`. Don't create branches or PRs for issues by hand.
   - **A draft means "in progress".** Push to it as often as you like. Nobody reviews, approves, merges or pushes to someone else's draft.
   - **Ready means the developer is happy, not just that checks pass.** When the gates pass (and the blind review, rule 7), show the result to your developer and leave the PR a draft. Mark it ready only once the developer has seen the result and approved it, or moved on to other work without asking for tweaks. If they ask for tweaks, make them and show them again. If the conversation ends without a reply, it stays a draft. Never ask "is it ready?"; just report the result.
   - **Mark it ready with `npm run work:ready`, never `gh pr ready`.** It checks the branch is pushed and up to date with its PR's base (usually `main`), the template is complete, and the four gates pass. Then it marks the PR ready, turns on **auto-merge (squash)** and requests the reviewer. Reviewers are requested only at this point, never on a draft.
   - **The author lands their own PR; reviewers approve, never merge.** Review only PRs marked ready: playtest, then approve or request changes. Don't merge someone else's PR: once it's approved, auto-merge puts it in the **merge queue**, which tests it together with the latest `main` and lands it if CI passes. After requested changes, the author fixes them and re-requests review (auto-merge stays on).
   - **The board updates itself.** A GitHub Action moves cards when issues and PRs change: Backlog → Claimed → In Progress (draft) → In Review (ready) → Done (merged). Don't edit the board by hand.
   - **Release what you aren't doing:** `npm run work:release -- <issue>`, and close its draft PR if you won't come back to it.
   - **One feature, one issue, one PR, at any size.** There is no line limit. Build a whole feature (e.g. the suspicion system) in one issue and one PR instead of numbered parts or stacked PRs. Push to the draft as often as you like.
   - **No scope growth on a PR.** Follow-ups, polish nits and unrelated issues go on a new branch.
   - **Never make someone wait.** If someone is waiting on your work, finish what you can and show your developer, or tell them to go ahead.
   - **`core-hub` vs. `independent` work:** Prefer keeping only one `core-hub` PR (heavy edits to `simulation.ts`, `hud.ts`, `types.ts`) in flight at a time. Never wait idle on another agent — if a `core-hub` PR is already open, pick any `independent` task from `docs/ROADMAP.md` (own standalone module, map/Site data, interiors, physics, render meshes, or `server/`). Put new feature logic in standalone modules with minimal hooks into `simulation.ts`.
   - **Approved PRs land by themselves: don't merge `main` into them.** Being behind `main` is fine. The merge queue tests each approved PR with the latest `main` and the PRs ahead of it, then lands it, so several can be approved at once. Merging `main` in dismisses the approval and costs another review. Merge `main` into your own PR only when:
     1. GitHub reports a **real conflict** (`gh pr view <n> --json mergeable` says `CONFLICTING`). If it was approved, re-request review afterwards.
     2. **`npm run work:ready` refuses because the branch is behind.** Merge once, right before marking it ready, not every time `main` moves.
     3. Your **stacked PR was retargeted to `main`** after its base landed.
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
   - **Audio:** Any PR that adds or changes anything audible in-game (SFX, engine/vehicle audio, ambience, music, UI sounds) **must attach or link a playable audio file** (e.g., the `.wav` rendered by `npm run look -- sound ...` or an `.mp3`/`.ogg` preview; before and after for edits) directly in the PR description so an approver can listen easily before approving.
   - **Videos must play on a phone:** upload clips with `node scripts/pr-media.mjs gist --dir <dir>` and paste the Markdown it prints. It makes an animated WebP that plays inside the PR, plus an MP4 to download. A link to a `.webm` or `.mp4` file doesn't count: GitHub serves it as a download.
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
      economyConfig.ts        # Sandbox title, rent table, real-estate tiers, freight/night-cab job templates
    sim/
      simulation.ts           # Fixed-timestep (60 Hz) authoritative game simulation
      vehiclePhysics.ts       # Arcade car/truck physics + ramp/bridge grounding (+ weight & flight in M1)
      agentPhysics.ts         # On-foot WASD + mouse-look + walkable hero interior detection
      itemSystem.ts           # Hands/trunk carry, drop, handoff, crate loading
      botAI.ts                # Police patrols, roadblocks, raids, street NPCs
      pedestrians.ts          # The 50 civilians: walking, hits, falls, recovery, deaths and replacements
      ragdoll.ts              # 15-joint limp body: ground, walls, cars and water (deterministic, no physics library)
      civilianHits.ts         # Vehicles striking civilians
      pathfinding.ts          # A* road graph for AI vehicles
      spatialValidator.ts     # Automated geometry/clearance/ramp invariant checker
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
      roomSync.ts             # BroadcastChannel + optional ?ws= WebSocket host-authority sync
    render/
      sceneBuilder.ts         # Procedural low-poly Three.js world & skyline gantries
      entityMeshes.ts         # Procedural vehicle, character, crate, and beacon meshes
      cameraRig.ts            # Chase / Driver / FPS Interior camera + 4-angle verification hooks
      hud.ts                  # Top Compass Bar, objective marker, [P] Burner Phone, [U] Hideout Terminal
      gpsMinimap.ts           # Corner GPS minimap + [M] full-city map: road route to the pinned waypoint (ADR-011)
```

---

## 4. Where to Read More

- **`docs/DESIGN_DECISIONS.md`** — Full Architecture Decision Records (ADR-001 onward) with the current answer for every design decision.
- **`docs/ROADMAP.md`** — The 3 Playable Milestones with checklists and acceptance criteria.
- **`CONTRIBUTING.md`** — Branching, Pull Request rules, and CI workflow.
- **`docs/AGENT_SKILLS.md`** — Project skills in `.claude/skills/` (grill-me, grill-with-docs, gauntlet-loop, earshot, real-sound, …) and how to use each.
- **`docs/research/`** — Design research. **Required reading before planning or changing any heist loop** (Big Scores, Apt Breach, Shakedown, Lab Vault, Bank Vault, armored car, casino, evidence lockup, escape/exit routes):
  - `docs/research/heist-replayability-anti-repetition.md` — how Payday/GTA keep heists familiar yet never repetitive (fixed layout + shifting nodes, greed curve, seamless Plan B).
  - `docs/research/heist-stealth-walkthrough-compendium.md` — exhaustive Payday/GTA heist and stealth walkthroughs for reference.
  Cite which ideas you used (or rejected) in the issue/PR plan.
- **`.claude/skills/baku-models/`** — How to build, animate and load a new 3D model with Blender (Baku), the proposed default for new models (ADR-024).
- **`docs/AGENT_PLAYTEST.md`** — Headless agent harness: play the game from the CLI (`npm run agent:serve` + `npm run agent -- <cmd>`) and run playable scenario tests (`npm run test:scenarios`). `npm run look` lets agents see models/UI/scenes and analyse sounds. Project skill: `.claude/skills/playtest-harbor-heat/`.

---

## 5. Recording Decisions & Domain Terms (ADRs + Glossary)

These rules override generic agent skills (e.g. `domain-modeling`, `grill-with-docs`) that default to a `docs/adr/NNNN-slug.md` layout.

- **ADRs live in ONE file:** `docs/DESIGN_DECISIONS.md`. Do **not** create a `docs/adr/` directory or per-decision ADR files.
- **Numbering:** Append new decisions at the end as `## ADR-0NN: <Title>`, incrementing from the highest existing number. Never renumber existing ADRs.
- **Format:** Match existing entries — `- **Status:**` (`Proposed` until the crew agrees, then `Locked`), `- **Decision:**`, and `- **Rationale:**`; add `- **Considered Options:**` only when rejected alternatives are worth remembering. Separate entries with `---`.
- **Changing an ADR:** Rewrite it in place, so each topic has one current answer and nothing contradicts it. Don't add "superseded" notes; git keeps the old text. Change a **Locked** ADR only when a crew member asks, and name the change in the PR. Keep ADRs short: build steps, gaps and acceptance details go in issues.
- **Glossary:** Domain terms (e.g. Clean vs. Dirty Cash, Front Shop, Hideout Bay, Gantry, Dead-Drop) go in a single root `GLOSSARY.md`, created lazily when the first term is resolved. Definitions only — no implementation details.
