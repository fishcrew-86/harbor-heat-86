# Cyber Bench, step 1: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bench in the Hideout where Tier 1 and 2 parts are built and fitted into the drill and jammer, with the new set-down jammer, dumpsters to search and limited laptop stock.

**Architecture:** Part data and career rules are plain modules. The host's robbery state carries each drill's part and the jammer standing in the building; clients send a part as a number on the actions that exist. `simulation.ts` only gets hooks.

**Tech Stack:** TypeScript, Three.js, the scenario harness.

**Spec:** `docs/superpowers/specs/2026-12-31-cyber-bench-design.md`

## Global constraints

- One part per tool. Any tier fits straight away. Swapping is free and parts come out undamaged.
- Jammer, fitted or not: a 60 m circle where it is set down, 30 s, one use per job. Nobody in it can call the police, and a tripped alarm there waits.
- Stock tools can still do every heist. Stock drill numbers don't change.
- Materials and laptop stock refill every 7 town days. No countdown, no streak.
- Loose parts and materials survive a Raid and a bust. A fitted part goes with its tool.
- Nothing may need a new crew server to work. An older server only means searched dumpsters aren't shared.
- `PART_IDS` is append-only: its order is what goes over the wire.
- All numbers are placeholders until the balance pass.

## Numbers

| Part | Effect | From |
|---|---|---|
| `drill_quiet_1` | time ×1.25, heard ×0.7 | $900, or found |
| `drill_quiet_2` | time ×1.1, heard ×0.4 | 4 scrap |
| `drill_fast_1` | time ×0.85, heard ×1.5 | $900, or found |
| `drill_fast_2` | time ×0.65, heard ×1.2 | 4 scrap |
| `jam_long_1` | 45 s, 6 s to start | $900, or found |
| `jam_long_2` | 60 s, 3 s to start | 4 scrap |
| `jam_repeat_1` | 2 holds of 18 s | $900, or found |
| `jam_repeat_2` | 2 holds of 25 s | 4 scrap |

Bench $2,500 Clean. Laptop: one of each Tier 1 part a week. Dumpster, each week: 55% for 1-2 scrap and 10% for a Tier 1 part; by an electronics shop 85% for 2-3 scrap and 10% for a part.

## Review focus

1. **Reload while the jammer stands in a building:** it is still there, and belongs to nobody twice.
2. **The jammer's owner leaves the room:** whoever picks it up gets it, and nobody crashes.
3. **A save from a newer version names an unknown part:** the rest of the save loads.
4. **Drill swapped at home while a friend's game still shows it on a door:** the part on the door stays what it was when fitted.
5. **A call already ringing when the jammer goes on, or finishing just after it ends:** the first fails, the second gets through.

---

### Task 1: Parts and the career

**Files:** Create `src/game/data/benchParts.ts`, `src/game/modes/bench.ts`, `src/game/harness/cyberBenchScenarios.ts`. Modify `data/types.ts` (`CareerEconomyState.bench?`), `modes/saveGuard.ts`, `harness/scenarios.ts`.

**Produces:**
- `type BenchTool = 'drill' | 'jammer'`; `PART_IDS`; `type PartId`; `PARTS: Record<PartId, PartSpec>`; `partCode(id?: PartId): number` (0 is stock); `partOf(code: unknown, tool: BenchTool): PartId | undefined`
- `drillRates(part?: PartId): { time: number; heard: number }`; `jammerRates(part?: PartId): { holdSec: number; warmSec: number; holds: number }`; `JAMMER_RADIUS = 60`
- `interface BenchSave { fitted: Partial<Record<BenchTool, PartId>>; parts: PartId[]; scrap: number; stock: { week: number; sold: PartId[] }; searched: { week: number; ids: string[] } }`
- `bench(c): BenchSave`, `townWeek(day): number`, `fitPart(c, id): boolean`, `takePart(c, tool): boolean`, `buildPart(c, id): boolean`, `losePart(c, tool): PartId | null`, `stockLeft(c, id, week): number`

- [ ] Scenario `cyber bench: parts are built, fitted, swapped and taken out`: 4 scrap builds `drill_quiet_2` and leaves 0; 3 scrap builds nothing; fitting `drill_fast_1` over it puts `drill_quiet_2` back in `parts`; `takePart` empties the tool; `fitPart` for a part not in the drawer is false.
- [ ] Scenario `cyber bench: a damaged or newer save keeps what it can`: `{ fitted: { drill: 'jam_long_1', jammer: 'nope' }, parts: ['drill_fast_1', 'nope'], scrap: -3 }` loads as no fitted parts, `['drill_fast_1']`, 0 scrap. Both fail, then pass: `npm run test:scenarios -- "cyber bench"`.
- [ ] Commit.

### Task 2: Drill parts in a robbery

**Files:** Modify `sim/vaultHeist.ts`, `sim/vaultRobbery.ts`, `sim/storeHeist.ts`, `sim/storeRobbery.ts`, `sim/robberyBase.ts` (`RobberyWorld.part?: (tool: BenchTool) => PartId | undefined`), `sim/simulation.ts`.

**Consumes:** `partCode`, `partOf`, `drillRates`. **Produces:** `state.drill.part?: PartId` in both robberies; `fitOuter`, `fitGate` and `fit` take `value?: number`.

`drilled` stays in stock seconds and advances by `dt / time`, so jams stay at the same share of the job and changing drills halfway keeps the progress. Seconds left are `(sec - drilled) * time`.

- [ ] Scenario for the casino and the precinct, same seed for every part: real seconds to drill the gate are 75 × time within 0.5 s, jams left out; a guard `0.9 × heard range` away comes, one `1.1 ×` away doesn't.
- [ ] Scenario for the Gem Exchange: `drill_fast_2` opens the safe in 0.65 of the stock time.
- [ ] Co-op scenario through `CrewRoom`: a guest fits `drill_fast_2`, the host's state names it, both show the same seconds left. Commit.

### Task 3: The jammer you set down

**Files:** Create `sim/jammer.ts`, `harness/jammerScenarios.ts`. Modify the two robberies, `sim/perception.ts`, `sim/stickUp.ts`, `sim/securityCameras.ts`, `data/types.ts` (`PlayerInput.jam?: boolean`), `index.ts` (hold `[J]`), `data/itemConfig.ts` (description), the old jam scenarios.

**Produces:**
- `interface JamState { by: string; part?: PartId; pos: Vec3; warm: number; on: number }` at `alarm.jam?`, and `alarm.holds?: number` left this visit
- `jamming(alarm, at: Vec3): boolean`, `stepJam(alarm, dt): void`, `setJam(alarm, by, pos, part): boolean`
- acts `{ do: 'jam'; pos; value }` to set down or switch on again, and `{ do: 'jam'; i: 1 }` to pick up (the server already knows `jam`)
- grants `{ kind: 'jammer'; value: partCode }` (back on your belt) and `{ kind: 'jammer_lost'; value: partCode }`
- `GameSimulation.callsJammed(at: Vec3): boolean`

Rules: hold `[J]` 1 s within 60 m of the building's centre. The jammer leaves the belt and stands there. `[E]` picks it up. With a hold left, `[J]` anywhere in its circle switches it on again. While on, `alarmGraceSec` stands still. A call that would finish inside the circle fails; the clerk's button and the camera operator's phone wait. Picking up gives it to its owner if they are in the room, otherwise to whoever picked it up. When the place closes with it inside, the owner loses it and its part.

- [ ] Scenarios: a casino alarm with 12 s left rings at 12 + 30 s with the jammer and can't be held twice; switched on while quiet, the alarm tripped 10 s in still waits for the other 20; a witness 50 m away doesn't get through, one 70 m away does; a call that finishes 1 s after the hold does.
- [ ] Scenarios: `jam_long_1` does nothing for 6 s, then holds 45; `jam_repeat_2` holds twice and not a third time.
- [ ] Scenarios: pick up and keep the part; leave it and lose both; reload with it standing there and still pick it up once; in co-op a friend picks it up and it is back on the owner's belt, and with the owner gone it is on the friend's.
- [ ] Commit.

### Task 4: Losing and keeping

**Files:** Modify `sim/simulation.ts` (bust, hospital, Raid), `harness/cyberBenchScenarios.ts`.

- [ ] Scenarios: a bust that takes the drill takes its part and leaves loose parts and scrap; the same for the hospital and for a Raid on an open Tool Locker; a hidden drill keeps its part; storing a tool in the locker and taking it out keeps its part. Commit.

### Task 5: Laptop stock and the bench as furniture

**Files:** Modify `data/types.ts` (`'cyber_bench'`), `data/itemConfig.ts`, `data/placementSize.ts` (`[1.82, 1.36, 0.84]`), `sim/storefront.ts`, `sim/simulation.ts` (floor only, unpacking), `sim/storeParcel.ts`, `render/entityMeshes.ts`, `render/itemScreenIcons.ts`, `harness/look/modelCatalog.ts`.

- [ ] Scenarios: buy, carry home, place and pack a bench; buy `jam_long_1`, see it sold out until day 8, and unpack it into the drawer; cancelled or refused orders don't use up stock. Commit.

### Task 6: Dumpsters

**Files:** Create `sim/dumpsters.ts`, `harness/dumpsterScenarios.ts`. Modify `data/benchParts.ts` (electronics shops by building id), `sim/simulation.ts`, `net/roomSync.ts`, `server/types.ts`, `server/validators.ts`.

**Produces:** `dumpsters(city): { id: string; buildingId: string; x: number; z: number }[]`, with ids from position so a changed street layout can't rename them; `dumpsterFind(id, week, electronics): { scrap: number; part?: PartId }`, the same for everyone; peer field `searched?: { week: number; ids: string[] }`.

- [ ] Scenarios: hold `[E]` 2 s and get what `dumpsterFind` says; empty until the next week; letting go finds nothing; one knocked over or towed away is searched where it now is; a friend's search empties it for you; with the field stripped, as an older server does, both can still search. Commit.

### Task 7: Working at the bench

**Files:** Create `sim/cyberBench.ts`, `render/cyberBenchRig.ts`. Modify `sim/simulation.ts`, `index.ts`, `render/heistRigs.ts`, `render/vaultHeistFx.ts`, `render/storeHeistFx.ts`.

**Produces:** `class BenchHands { open; pick: number; work: { part: PartId; sec: number } | null; step(); steer(); prompt() }`, modelled on `WirePanel`.

A close view of the real bench. Your tools lie on the mat, and parts and material sit in the tray. Mouse moves between them, click picks one up, holding click for 2 s opens the tool, drops it in and closes it. `[E]` steps back. Fitted parts change the tool's shape on the bench, on the door and where the jammer stands.

- [ ] Scenarios: fit, swap, take out and build with real input; walking off, being shot and `[E]` all stop it and lose nothing; the tool in use on a door can't be worked on. Commit.

### Task 8: Sound and looks, then the gates

- [ ] `gem_drill` played quieter and lower for quiet parts, faster and louder for fast ones; a hum for the jammer and a dead line for a failed call. Preview with `npm run look -- sound`.
- [ ] Shots of the bench, each fitted tool and the jammer's circle, before and after, day and night. Blind review from a clean folder, 5 rounds at most.
- [ ] `npm run typecheck`, `npm run verify:spatial`, `npm run build` and the scenarios named above, then GitHub runs the rest.
