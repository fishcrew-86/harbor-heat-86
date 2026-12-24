# OTIS Elevator and Harbor Credit Tower Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harbor Credit Tower gets a playable lobby, top floor and roof, joined by a reusable elevator.

**Architecture:** Elevators are map data (`city.elevators`). A standalone sim module steps doors and rides and changes only the rider's height, since a shaft's cabs share x and z. The crown becomes its own hollow building standing on the tower's roof deck.

**Tech Stack:** TypeScript, Three.js, the headless scenario harness.

**Spec:** `docs/superpowers/specs/2026-12-23-otis-elevator-credit-tower-design.md`

## Global Constraints
- Floors at y = 0, 44 and 50; tower centre (-74, -98); crown 22 x 18 x 6. The skyline outline is unchanged.
- Transit is 1.5 s with a floor counter and a chime. Trips up are refused at Heat 3+ (`HEAT.lockdown`); trips down never are.
- No stairs, loot, income or buying. Lockdown text: `ELEVATOR LOCKDOWN — DOWN ONLY`.
- 165 fps on High; repeated furniture is instanced or merged and lights go through the pool.

## Review Focus
- Heat reaches 3 while the player is upstairs: they can still ride down.
- Riding with bulk loot: it is still in hand on arrival.
- A crewmate in the same cab: they arrive too, and nobody is seen sliding through the 6 m between top floor and roof.
- Running at the terrace or roof edge: the parapet holds.
- Death, arrest or save recovery during a ride: the ride is cancelled and the player is not moved.

### Task 1: Elevator module
**Files:** Create `src/game/sim/elevators.ts`, `src/game/harness/elevatorScenarios.ts`; modify `src/game/data/types.ts`, `src/game/harness/scenarios.ts`.

**Interfaces (produces):**
- `ElevatorDef { id; buildingId; label; x; z; nx; nz; width; depth; stops: { id; label; short; y }[] }`; `CityConfig.elevators?: ElevatorDef[]`
- `class Elevators { constructor(city); states; colliders(): SolidBox[]; prompt(agent, heat): string | null; press(agent, heat): ElevatorResult | null; join(id, to, agent): void; step(agents, localAgent, dt): ElevatorEvent[] }`

- [ ] Scenario: from the lobby cab, [E] picks the top floor, and the player arrives at y = 44 carrying the same bulk item.
- [ ] Scenario: a second [E] before the doors close picks the roof (y = 50).
- [ ] Scenario: at Heat 3 the lobby cab refuses to leave; from y = 44 it still reaches y = 0.
- [ ] Scenario: a rider killed in transit is not moved.
- [ ] Run them and see them fail, implement, see them pass, commit.

### Task 2: Tower data
**Files:** Create `src/game/data/creditTower.ts`; modify `src/game/data/harborCity.ts` or the layer that adds City Hall.

**Interfaces (produces):** `addCreditTower(city: CityConfig): CityConfig`; site `bldg_credit_tower` with nodes `front`, `elevator_f1`, `elevator_f10`, `elevator_roof`; building `bldg_credit_tower_top`.

- [ ] Scenario: walk from North Ring St through the doors to the cab, then every seat and station on each floor.
- [ ] Scenario: sprint and jump at all four terrace and roof edges; the player stays up.
- [ ] Implement; `npm run verify:spatial` reports 0 errors; commit.

### Task 3: Simulation hooks and multiplayer
**Files:** Modify `src/game/sim/simulation.ts`, `src/game/net/remotePeerState.ts`.

- [ ] Scenario: a peer whose height jumps 6 m snaps instead of gliding.
- [ ] Scenario: a ride message moves a player standing in that cab and ignores one outside it.
- [ ] Hook prompt, [E], step and colliders; send the ride to crewmates; commit.

### Task 4: Light use
**Files:** Create `src/game/sim/towerStations.ts`.

- [ ] Scenario: sit on a sofa and stand up by moving; run the coffee machine; read the directory; look through the telescope and leave it.
- [ ] Implement; commit.

### Task 5: Art, sound and light
**Files:** Create `src/game/render/creditTowerInterior.ts`, `src/game/render/elevatorMeshes.ts`; modify `sceneBuilder.ts`, `sfxBank.ts`.

- [ ] Lobby, top floor, roof, moving doors, lit floor counter, OTIS nameplate, chime and door sounds.
- [ ] Before and after captures by day and night; frame time in the lobby, on the terrace and on the street no worse than nearby areas.
- [ ] Commit.

### Task 6: Acceptance
- [ ] `typecheck`, `verify:spatial`, `build`, `test:scenarios`.
- [ ] Blind review of the captures (AGENTS.md rule 7), at most 5 rounds.
- [ ] Update PR #526 with media and results, then ask the developer to playtest.
