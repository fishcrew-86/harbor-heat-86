# Development Roadmap (`harbor-heat-86`)

> **Guiding Principle:** *"Play Your Way"* — get every critical system to a **95% simple playable loop** first before expanding loops within each system. Every PR must compile cleanly, pass `npm run verify:spatial` (0 errors), and keep the game playable for 1–3 friends.

---

## MVP-First 2-Queue Backlog (Zero-Wait Parallel Work)

To let multiple developers/agents work simultaneously without waiting on each other (even across usage limits or time zones), the MVP backlog is split into **two queues**:

- **Queue 1 (`core-hub`):** Heavy edits to shared hub files (`simulation.ts`, `hud.ts`, `types.ts`). **Soft rule: keep at most 1 `core-hub` PR in flight at a time.**
- **Queue 2 (`independent`):** Standalone modules, map/Site data, interiors, physics, render meshes, `server/`, and scenarios. **Grab any item anytime — zero waiting, merge in any order.**

> If a `core-hub` PR is already open, pick from **Queue 2 (`independent`)**. Put new feature logic in standalone modules with minimal hooks into `simulation.ts`.

---

### Phase 0 — Decision Gate (1 hr Crew Sign-Off)

Before diving deeper into Phase 1/2 work, lock the remaining `Proposed` ADRs so neither agent builds throwaway architecture:

- [ ] **Lock ADR-013** — one persistent Harbor City on the crew server, with crew-code join.
- [ ] **Defer ADR-030 (Jolt Physics `#405`), ADR-029 (Mistreevous/Yuka AI), and ADR-023 (50–75% building rescaling `#242` / OTIS elevators `#240`)** to post-MVP expansion. The Art Gallery (`#858`) is the exception and goes ahead now.
- [x] **Co-op rules decided:** parties, knockdown and the heist cut vote (ADR-032).

---

### Queue 1 — `core-hub` *(1 in flight at a time)*

**Multiplayer comes first:** items 2 and 6 below lead, so every later feature is built and tested with friends. Parties and knockdown (ADR-032) follow them.

1. **Clear existing colliding PRs in order:**
   - [ ] `#311` (Key Rack) & `#312` (Fleet Screen)
   - [ ] Reconcile `#220` (Placement Mode) against `origin/main`'s existing `placementPreview`
   - [ ] `#288` (Power Cooler) → `#221` (Moving Day) → `#222` (Tier 3 Hidden Room)
   - [ ] Trim & merge `#4` (Curfew)
2. **Multiplayer-ready seam in `simulation.ts`:**
   - [ ] Key player state by `playerId` behind a shared command boundary.
   - [x] Shared town clock (`townTime.ts`, `server/townTime.ts`, `#635`) and curfew (`#4`).
   - [ ] Replace remaining non-deterministic `Date.now()` / `Math.random` calls in sim logic with deterministic sim clock/RNG.
   - [ ] Freeze a versioned save schema (`localStorage` → server disk migration path).
   - [ ] Add a lightweight feature-module hook list so new features add only 1–2 lines to `simulation.ts`.
3. **Hideout `[U]` cutover (`#313`):**
   - [x] Every usable item and counter opens its own `[E]` screen; the `[U]` Hideout Terminal is gone (`#542`).
   - [x] In-person Loan Shark payment (`#317`), at the back of the pawn shop in Chrome Alley (ADR-033).
4. **Wire combat & heat ladder (`#47`):**
   - [ ] Plug in `onFootAI.ts`, actual player health damage from cops/gangs, all 5 heat levels (#47, including the police helicopter and citywide lockdown), gangs shooting back, and hospital recovery (on top of existing bust/impound/raid code).
5. **Wire heists & street orders (`#20`, `#365`, `#3`):**
   - [ ] Plug `heistEngine.ts` + Search Zone alarms into Harbor Credit Bank (the one full Big Score).
   - [x] One clerk-at-gunpoint stick-up that works in all 16 Quick Stop shops (#20, #564). Opening the back room for more is still to do.
   - [ ] Heist cut vote with Lock In (ADR-032).
   - [x] Plug `streetOrders.ts` into `burnerPhone.ts` & `simulation.ts`.
6. **Connect client to crew server (`#25`, `#238`):**
   - [x] Persistent internet crew server (`server/`, `#635`, `#654`) with shared loot, heists, police, gunfire, and disk saves.
   - [x] Passenger riding in cars, vans, boats, and bush plane (`rideAlong.ts`, `passengerSeats.ts`, `#635`).

---

### Queue 2 — `independent` *(Zero waiting, merge in any order)*

- [ ] **Review queue & housekeeping:** Review/merge the 5 Baku art PRs (`#426`, `#428`, `#430`, `#432`, `#434`) and close stale/superseded issues (`#338`, `#2`, completed map-cutover umbrellas).
- [ ] **Map & Site placements:** Add **Hospital** & **Loan Shark** Site nodes (placeholders on existing buildings are fine until dedicated art lands), move `front_laundromat`'s `counter` inside the building, and add 4–6 district Alley Dead-Drop placements (beyond `drop_chrome`).
- [ ] **Bank interior prep:** Add utilitarian ADR-020 interior mezzanine + missing Site nodes (`breach`, `getaway`, `guard_*`, `camera_*`) to `harborBank.ts` / `bankInterior.ts`. *(Do not over-polish firefight cover inside the `24×18 m` footprint — `#242` rescales it post-MVP.)*
- [ ] **Continuous time (ADR-025):** remove the Outskirts clock pause, make a day about 24 minutes, freeze everything an offline player owns or owes. Touches `economy.ts`, `fleet.ts`, `hud.ts` and `simulation.ts`, so treat it as `core-hub`.
- [x] **Resume session (ADR-025):** reloading or reconnecting within two real hours puts the player back where they were, with their carried items and active jobs.
- [ ] **Smuggling hazards:** radar ceiling and Coast Guard patrol boats (`#452`, `#456`), then wire them into the game.
- [x] **First session:** join screen, pause/settings menu with a controls screen, and a skippable chain of welcome texts on the burner phone.
- [ ] **Performance:** hold the frame rate bar below; measure early, before police and multiplayer add load.
- [x] **Cargo weight scalar (`#7`, `#441`):** Physical cargo weight handling & load gauge merged.
- [ ] **Smuggling hazards wiring (`#6`):** Draft PR `#743` wires `smuggleHazards.ts` (deposits, radar ceiling, Coast Guard spotlights, 60/40 escrow).
- [ ] **Active Loop & World-Memory Draft PRs:** `#769` (tactile skill atoms & fair-failure guardrails, `#734`), `#770` (*Motor Town* town supply boosts & return-load chains, `#732`), `#772` (co-op freight/smuggling & shared pier fishing, `#733`), and `#774` (notoriety records & reactive car radio dispatch stings, `#735`).
- [ ] **Standalone `src/game/sim/onFootAI.ts` (+ unit tests):** Stateless on-foot cop/guard loop (`patrol → LOS → Search Zone inspect / chase / shoot`) behind a thin interface so ADR-029 can replace it post-MVP. *(Note: `botAI.ts` is currently vehicle-only.)*
- [ ] **Standalone `src/game/sim/heistEngine.ts` (+ unit tests):** Big Score state machine (2–3 randomized micro-nodes, fail-forward quiet → Search Zone → loud escalation, greed-curve extra loot bags) + lightweight Quick Stop template, bound strictly to ADR-020 Site nodes.
- [x] **Standalone `src/game/sim/streetOrders.ts` (+ unit tests):** Burner-Deck NPC order generator + shared curfew payout helper.
- [ ] **Crew server (`server/`, `#25`, `#227`):** Crew-code room, persistent disk save loader, 8-bay offline Hideout ownership, and message validators.
- [ ] **Remote peer & passenger visuals (`#342`, `#238`):** Render remote friends on foot via `crewMeshes.ts` (replacing hardcoded sedan rig in `entityMeshes.ts`) + add passenger seat transforms to cars, vans, boats, and bush plane.
- [ ] **Big Score pass, Art Gallery and Armored Depot first (`#799`, ADR-037, ADR-038):** can start now: the new Gallery building (`#858`), cameras (`#801`), the canvas-cutting minigame (`#859`) and security shutters (`#860`). After `#836`: the Gallery heist (`#861`), the Depot heist (`#862`), then its truck (`#863`). After `#845`: town weather (`#864`).
- [ ] **Regression & co-op scenarios (`scenarios.ts`):** Play-Your-Way checks (Freight, Taxi, Fishing, AI Fleet, Dirty → Clean Laundering `#21`) + 2–3 client headless co-op smoke test + launcher/Docker updates.

---

### MVP Exit Gate (Locked When Complete)

Sized for 8 crew members with 2–3 online.

- [ ] Friends join **one persistent Harbor City** through a Cloudflare tunnel link + crew code (`#25`), served from a crew member's home.
- [ ] Each player owns a separate persistent Hideout Bay (`#227`), with no menu that works away from its item (`#313`).
- [ ] Friends can party up, revive each other and vote on heist cuts (ADR-032).
- [ ] Friends see each other on foot (`#342`) and can get in, ride and get out of cars, vans, boats and the bush plane (minimal `#238`; no shooting from seats).
- [ ] Time is continuous, and an offline player's money, debts and Hideout freeze (ADR-025).
- [ ] Every core loop operates at **95%** end-to-end: full Bank Heist (stealth or loud) → launder payout at a Front (`#21`), stick-ups in all 16 shops (`#20`), burner-phone orders with a supplier pickup and a deadline, curfew paying more (`#3`), plane and boat smuggling with cargo weight, radar and patrol boats (`#6`/`#7`), and all 5 police levels with gang fire and hospital (`#47`).
- [ ] A new friend can find their first job from the join screen and phone texts alone.
- [ ] **165 fps at all times on Noah's PC at the High preset.** 1% lows are exempt, with no floor on them.
- [ ] One full 2–3 player playtest.
- [ ] Existing Play-Your-Way loops pass regression checks (Freight, Taxi, Fishing, AI Fleet).
- [ ] `npm run typecheck`, `npm run verify:spatial` (0 errors), `npm run build`, and `npm run test:scenarios` all pass.

---

## Post-MVP Expansion Order (Milestones 2 & 3)

Once the MVP Exit Gate is locked, expand each system in this order:

1. **Reusable Hustle Station Template (`src/game/sim/hustles/` registry):** Build one placeable-station framework (`input → process/mini-check → output crate → sell`) so independent agents can roll out M2/M3 hustles in parallel:
   - [ ] **Player Hustle Specialties (`#8`):** Starting specialty perks with zero hard lockouts.
   - [ ] **Chemistry Lab & Purifying (`#9`):** Cook & purify stimulants/compounds through purity tiers.
   - [ ] **Indoor Hydroponic Farms & Plant Genetics (`#10`):** Grow strains & select genetics traits (yield, potency, growth speed).
   - [ ] **Water Purity / Hydro-Farming (`#11`):** Filter & purify water for direct sale or optional farm boosts.
   - [ ] **Aquaculture / Fish Farming (`#12`):** Raise exotic fish species in hideout tanks.
   - [ ] **Playable Shady Storefront & Appraisal (`#13`):** Walkable counter for stolen goods, haggling & surprise inspections.
   - [ ] **Security Keycard Cloning (`#14`):** cloning for vault shortcuts, locked crates & black-market sale.
   - [ ] **Cyber Bench (`#24`):** fit parts into the vault drill and alarm jammer, in four tiers.
   - [ ] **CSGO-Style Locked Crates (`#15`):** Animated reel/reveal for rare loot, parts, cards, or scrap.
   - [ ] **Shady Trading Card Shop (`#16`):** Genuine vs. counterfeit/weighted packs, precision scale & UV check, bluffing.
   - [x] **Rat Ranching (`#395`):** Breed rats in a Rat Pen, box them up and sell them on the laptop.
   - [ ] **Bio/Organ Transport (`#396`) & Hireable NPC Runners/Techs (`#5` remaining half).**
2. **Engine & World Upgrades:**
   - [ ] **ADR-029:** Swap Mistreevous/Yuka AI behind the Phase 1 `onFootAI.ts` interface.
   - [ ] **ADR-030:** Jolt Physics (`#405`).
   - [ ] **ADR-023:** 50–75% block Big Score rescaling except the Art Gallery (`#242`), OTIS elevators (`#240`), playable skyscraper interiors (`#241`).
3. **Polish & Toys:**
   - [ ] In-game radio (`#404`), multi-crew gunner/dropper roles (`#17`), friend-in-hideout permissions (`#320`), extra decor/security (`#321`/`#322`), shared crew tablet (`#398`), rooftop stashes (`#23`).

---

## Already Landed on `main` (Baseline Reference)

- [x] **Clean Cut:** Sub Rosa & MMO legacy code removed; unified Sandbox (`modes/sandbox.ts`).
- [x] **In-game radio (`#404`, `#659`, `#702`):** Synced car radio playing from the vehicle and fading on foot.
- [x] **Underground tunnels (`#643`, `#646`, `#677`):** Utility tunnels with 5 exits, police exit blocking (`tunnelHunt.ts`), and Neon Grid GPS tunnel layer (`#701`).
- [x] **Harbor Gem Exchange (`#558`), OTIS elevators & first-person gunplay (`#650`, `#653`), dismounting police/gang crews (`#461`).**
- [x] **Neon Grid GPS Minimap (`#701`, ADR-011):** Corner minimap with searchable destinations, street names, waypoint pinning & pathfinding route (`[M]` full-city map).
- [x] **Play-Your-Way Starter Loops:** Freight (`#27`), Taxi (`#26`), Fishing (`#394`), AI Fleet (`#22`), Money Washing (`#21`), Street Hold-ups (`#380`).
- [x] **Weapons, Perception & Stakes Base:** Six guns + SFX (`#354`/`#369`), Suspicion 1–7 (`perception.ts`, breakable glass, bodies, masks), bust/fine/impound/raid plumbing.
- [x] **Hideout & Offshore Base:** Hideout Essentials 1–3 (bed, cash stash, tool locker, Darkweb laptop + dead-drop `drop_chrome`), `placementPreview`, Bush Plane (`#258`), Speedboat (`#237`), Offshore Islands (`#246`), `crewMeshes.ts`.
