# Civilian Ragdolls, Part 1: Ragdoll and Vehicles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Civilians hit by a player's vehicle ragdoll, get hurt or die, and then get up or are replaced out of sight.

**Architecture:** A standalone 15-point ragdoll solver (position-based, fixed step) lives in `sim/ragdoll.ts`. `PedestrianPopulation` owns health and states and takes every hit through one `hit()` method. `GameSimulation` detects vehicle contact and credits kills; `PedestrianMeshes` draws walking and limp people from the same joint points.

**Tech Stack:** TypeScript, Three.js 0.174, the repo's own scenario runner. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-16-civilian-ragdolls-design.md`

**Scope:** The spec's delivery step 1 only. Guns, and shove plus debris, each get their own plan after this lands.

## Delivery

Two issues, one PR each, because step 1 exceeds the ~400-line guide:

- **PR A, Tasks 1–3:** the simulation. Nothing in the game calls `hit()` yet, so players see no change.
- **PR B, Tasks 4–7:** vehicle hits, drawing, sound, captures and review.

Before Task 1, with Noah's OK: create both issues, tell Alex (who has #297, #303 and #305 open in the same files), then run `npm run work:start -- <issue> --worktree <dir>` and bring the spec and this plan onto that branch. Start PR B from `main` once PR A has merged.

## Global Constraints

- Civilians have 150 health. Damage does not heal.
- Vehicle closing speed under 3 m/s: stumble, 0 damage. 3–18 m/s: ragdoll, damage rising linearly from 10 to 140. Over 18 m/s: dead.
- The same source cannot damage the same person again for 1 s. A person is 75 kg.
- Lie still 1–3 s, get up in about 1.2 s, stumble for about 0.6 s. Below 75 health, walk at 60% pace.
- Bodies stay at least 60 s, then go when unseen; after 3 minutes they fade out. At most 8 bodies, and at most 8 awake ragdolls.
- "Unseen" means over 150 m from every player, or behind buildings. Camera direction is never used.
- A kill caused by a player: `addCrimeHeat(1, ...)`, once. No money, drops or objectives.
- Host only. Deterministic: no `Math.random` or `Date.now` in the simulation.
- No gore. No jaywalking except the shortest clear way back to a sidewalk.
- No new dependency, and no change to `traffic.ts`.
- All numbers above live in one exported `CIVILIAN_TUNING` object in `src/game/data/civilianConfig.ts`.

## Review Focus

1. A car pinning someone against a wall: the body stays on the near side of the wall and limbs keep their length (Task 1).
2. The player drives off mid-ragdoll, past 150 m: the person still settles, gets up and walks away (Task 2).
3. A car parked on top of someone who is ready to get up: they wait, then rise once it leaves (Task 2).
4. Driving through a crowd of more than 8: the caps hold, and nobody is left frozen (Task 3).
5. A car grinding on someone for several seconds: one hit per second at most, and one Heat for the kill (Task 4).

## Files

| File | Responsibility |
|---|---|
| `src/game/data/civilianConfig.ts` (new) | `CIVILIAN_TUNING` and `vehicleDamage` |
| `src/game/sim/ragdoll.ts` (new) | Joint points, links, limits, contacts, sleep. Knows nothing about civilians |
| `src/game/sim/pedestrians.ts` | Health, states, `hit()`, getting up, returning, replacement |
| `src/game/sim/civilianHits.ts` (new) | Finds vehicle–civilian contact and turns it into hits |
| `src/game/sim/simulation.ts` | Wiring: ragdoll world, hits, Heat, events, traffic obstacles |
| `src/game/render/pedestrianMeshes.ts` | Draws every civilian from joint points |
| `src/game/audio/sfxBank.ts`, `src/game/index.ts` | Thud sound, playback, render alpha |
| `src/game/harness/*` | Scenarios, `placeCivilian` cheat, `civilians` record loop, limp model |

Run one scenario group with `npm run test:scenarios -- civilians`. Every scenario name below starts with `civilians`.

---

### Task 1: Ragdoll solver

**Files:** Create `src/game/sim/ragdoll.ts`. Test in `src/game/harness/scenarios.ts`.

**Interfaces:**
- Consumes: `SolidBox` (`sim/math`), `CarBody` (`sim/propCollision`), `Vec3`.
- Produces:

```ts
export const JOINTS = ['head','neck','chest','shoulderL','shoulderR','elbowL','elbowR','handL','handR',
  'hipL','hipR','kneeL','kneeR','footL','footR'] as const;
export type Joint = typeof JOINTS[number];
export const LINKS: readonly (readonly [Joint, Joint])[];
export interface RagdollWorld {
  groundAt(x: number, z: number, y: number): { y: number; isWater: boolean };
  boxes: readonly SolidBox[];
  cars: readonly CarBody[];
}
export interface Ragdoll {
  points: Vec3[]; prev: Vec3[]; // JOINTS order; prev = before the latest step, for drawing
  vel: Vec3[]; rest: number[];  // rest length per LINKS entry
  asleep: boolean; calmFor: number; awakeFor: number; inWater: boolean;
  impact: number;               // hardest ground or wall contact this step, m/s
}
export function standingPoints(pos: Vec3, yaw: number, scale: number): Vec3[];
export function makeRagdoll(points: Vec3[], vel: Vec3): Ragdoll;
export function pushRagdoll(r: Ragdoll, at: Vec3, dv: Vec3, radius: number): void; // wakes it; full dv at `at`, falling to 30% beyond radius
export function stepRagdoll(r: Ragdoll, world: RagdollWorld, dt: number): void;
export function hipCentre(r: Ragdoll): Vec3;
```

Standing joint heights at scale 1, matching the current mesh: head 1.67, neck 1.51, chest 1.25, shoulders 1.40 (x ±0.24), elbows 1.10, hands 0.79, hips 0.91 (x ±0.10), knees 0.49, feet 0.09. Masses in kg: head 5, neck 2, chest 22, shoulders 4 each, elbows 2 each, hands 1 each, hips 10 each, knees 4.5 each, feet 1.5 each (75 in total). Contact radii: head 0.13, torso joints 0.12, limb joints 0.07.

- [ ] **Step 1: Write the failing scenarios.** Use a shared `ragdollWorld(h)` test helper built from `querySupportSurface` and `h.sim.staticColliders`. After every tick of every case, assert that each link is within 5% of its rest length and no joint is more than 0.05 m below the ground.

```ts
// 'civilians: a ragdoll falls, settles lying down and repeats exactly'
//   thrown at 8 m/s on open road: asleep within 6 s; head below 0.5 m; two runs give equal points (JSON.stringify)
// 'civilians: a ragdoll stays on its side of walls, kerbs, ramps and water'
//   thrown at 15 m/s at a building wall: every joint stays outside the wall box
//   thrown up a ramp: it settles on the surface
//   thrown into the canal: inWater becomes true
// 'civilians: a car pinning a ragdoll to a wall cannot push it through'   (Review Focus 1)
//   a CarBody closes at 3 m/s to 0.3 m from the wall and holds 2 s: every joint stays on the near side
// 'civilians: knees and elbows never bend backwards'
//   during a 12 m/s tumble, kneeForward >= -0.03 m and elbowForward <= 0.03 m, measured as in Step 3
```

- [ ] **Step 2: Run** `npm run test:scenarios -- civilians`. Expected: typecheck or import failure for `../sim/ragdoll`.
- [ ] **Step 3: Implement `ragdoll.ts`.** Per tick: copy `points` to `prev`, pick the boxes near the body once, then run 4 substeps. Each substep applies gravity 9.81, predicts positions, runs 6 constraint passes, then sets `vel` from the movement.

```text
each constraint pass, in order:
  links     both ends move by inverse mass to the rest length. Besides the bones, brace the torso
            (shoulder–shoulder, hip–hip, each shoulder to both hips, chest to shoulders, hips and neck)
            so it keeps its shape
  limits    right = shoulderR - shoulderL; up = neck - mid(hips); forward = cross(right, up), normalized
            kneeForward  = dot(knee - mid(hip, foot), forward)        -> push to >= 0
            elbowForward = dot(elbow - mid(shoulder, hand), forward)  -> push to <= 0
            hip–foot and shoulder–hand at least 35% of their full reach
            head at least 0.35 * scale from the chest, so the neck can't fold flat
  contacts  ground: lift to groundAt + radius. Boxes: push out along the shallowest face, and if
            prev -> point crossed the box, out of the face it entered by
            cars: same test in the car's frame, only above car.pos.y + 0.35, so a car rolls over
            someone lying down
after the passes: contact friction 0.55, restitution 0.1, speed cap 30 m/s
```

  Walls run last in each pass, after cars, so a wall always wins a pinch. Sleep once every joint stays under 0.15 m/s for 0.4 s, or after 10 s awake. In water: drag, float for 2 s, then sink to 1.2 m under the surface and sleep.
- [ ] **Step 4: Run** `npm run test:scenarios -- civilians` and `npm run typecheck`. Expected: all pass, 0 errors.
- [ ] **Step 5: Commit** `feat: jointed ragdoll solver for people`.

### Task 2: Health, hits, getting up and walking back

**Files:** Create `src/game/data/civilianConfig.ts`. Modify `src/game/sim/pedestrians.ts`. Test in `scenarios.ts`.

**Interfaces:**
- Consumes: Task 1.
- Produces:

```ts
// civilianConfig.ts
export const CIVILIAN_TUNING: { /* every Global Constraints number */ };
export function vehicleDamage(closing: number): number; // 0 below 3; 10..140 over 3..18; Infinity above 18

// pedestrians.ts
export type CivilianState = 'idle' | 'planning' | 'walking' | 'waiting'
  | 'stumbling' | 'ragdoll' | 'down' | 'gettingUp' | 'returning' | 'dead';
export interface Pedestrian { /* existing fields, state: CivilianState, plus */
  health: number; scale: number; ragdoll?: Ragdoll;
  rise: number;  // 0..1 while gettingUp
  faceUp: boolean;
  fade: number;  // 1 = solid, 0 = gone (Task 3)
}
export interface CivilianHit {
  sourceId: string; byPlayer: boolean; point: Vec3;
  dv: Vec3;      // velocity change at the point, m/s
  damage: number; knockdown: boolean;
}
export interface CivilianEvent { seq: number; type: 'impact' | 'killed'; id: number; pos: Vec3; speed: number; byPlayer: boolean }
// PedestrianPopulation
hit(id: number, hit: CivilianHit): 'ignored' | 'stumbled' | 'down' | 'killed';
place(id: number, pos: Vec3, pauseSec: number): void; // tests and captures only
readonly events: CivilianEvent[];                     // the newest 32
step(dt, observers, bodies, cars, world?: RagdollWorld): void; // without a world, behaviour is unchanged
```

`scale` is today's render formula, `0.94 + (id * 7 % 13) / 100`, moved here.

- [ ] **Step 1: Write the failing scenarios.**

```ts
// 'civilians: damage follows closing speed'
//   vehicleDamage(2.9) === 0; (3) === 10; (10.5) === 75; (18) === 140; (18.1) === Infinity
// 'civilians: someone hurt gets up, walks back to a sidewalk and starts a new trip'
//   75 damage, knocked into the road: states in order ragdoll, down, gettingUp, returning, then walking
//   health === 75; `down` lasts 1..3 s; every `returning` step gets closer to its goal; within 60 s nav.isWalkable(pos)
// 'civilians: below half health people limp'
//   at 74 health the walking speed is 60% of the same walker's speed at 150
// 'civilians: a stumble does no damage and keeps the trip'
//   knockdown false: 'stumbled', health 150, walking again after 0.6 s with the same final path point
// 'civilians: one source hurts a person at most once a second'
//   two hits 0.5 s apart from one source: damage once. A different source counts straight away
// 'civilians: people finish getting up after the player leaves'       (Review Focus 2)
//   hit, then step with observers 400 m away: walking again within 60 s
// 'civilians: nobody stands up into a parked car'                     (Review Focus 3)
//   a CarBody over the body for 10 s: stays 'down'. Remove it: 'gettingUp' within 1 s
```

- [ ] **Step 2: Run** the group. Expected: the new scenarios fail to compile or fail.
- [ ] **Step 3: Implement.**
  - `hit()` ignores people who are not `near`. Damage applies to anyone alive, including someone already down. A repeat hit inside the cooldown still applies `dv`. Health 0 means `dead`, with one `killed` event.
  - Going limp builds the ragdoll from `standingPoints` plus the walking velocity, then calls `pushRagdoll` with radius 0.5.
  - Step ragdolls, `down`, `gettingUp` and `returning` every tick for everyone, near or far. The far-tier skip applies to normal walking only.
  - `pos` follows the hip centre on the ground while limp. `down` lasts `1 + 2 * damage / 140` s, at most 3. `faceUp` is whether torso forward points up, and `yaw` comes from the hips-to-head direction.
  - `returning`: march 16 directions in 0.5 m steps, up to 25 m. Stop a direction at a solid box, water or a step over 0.35 m. Take the shortest one that reaches a walkable cell where `randomReachablePoint(p, 12, 65)` is non-null, and wait while a car is about to cross the way. With no result, stay idle and set a private `retire` flag for Task 3.
  - `plan()` and `move()` skip everyone in a hit state. Use a separate `rng(1216)` so untouched walkers behave exactly as today.
  - A ragdoll that sleeps with `inWater` is dead, credited to its last hit.
- [ ] **Step 4: Run** `npm run test:scenarios -- civilians` and `npm run test:scenarios -- pedestrians`. Expected: all pass, with the existing pedestrian scenarios unedited.
- [ ] **Step 5: Commit** `feat: civilian health, knockdowns and recovery`.

### Task 3: Bodies and replacements

**Files:** Modify `src/game/sim/pedestrians.ts`. Test in `scenarios.ts`.

**Interfaces:**
- Consumes: Task 2.
- Produces: an optional last `step` parameter, `seen?: (p: Vec3) => boolean`, meaning "can any player see this point". Without it, everything within 150 m of an observer counts as seen. `people.length` stays 50: the replacement takes the body's slot with the next unused id.

- [ ] **Step 1: Write the failing scenarios.**

```ts
// 'civilians: a body stays a minute, goes unseen, and a new person walks in from out of sight'
//   unseen from 10 s: still there at 59 s, gone by 62 s
//   the replacement has a new id, 150 health, and seen(start) === false; people.length === 50 on every tick
// 'civilians: a body in plain sight fades after three minutes'
//   always seen: fade === 1 at 179 s; fades over 2 s; replaced by 183 s
// 'civilians: a crowd of twelve respects the body and ragdoll caps'    (Review Focus 4)
//   kill 12 in one tick: never over 8 awake; at most 8 bodies once unseen ones can go
//   hurt 12 in one tick: all 12 are walking again within 90 s
```

- [ ] **Step 2: Run** the group. Expected: the three new scenarios fail.
- [ ] **Step 3: Implement.** Over 8 awake, put the longest-awake ragdoll to sleep where it lies, once it touches the ground. Over 8 bodies, remove the oldest unseen one even before its 60 s; if all are seen, start fading the oldest. Replacement starts come from the same connected sidewalk runs `createPopulation` uses, unseen and at least 3 m from anyone; with no such place, try again next second. Anyone flagged `retire` is replaced as soon as they are unseen.
- [ ] **Step 4: Run** the `civilians` and `pedestrians` groups. Expected: all pass.
- [ ] **Step 5: Commit** `feat: civilian bodies and out-of-sight replacements`. Run the four gates, show Noah, and follow the PR flow for PR A.

### Task 4: Vehicles hit civilians

**Files:** Create `src/game/sim/civilianHits.ts`. Modify `src/game/sim/simulation.ts` (the population block in `step()`), `src/game/harness/agentHarness.ts` and `commands.ts`. Test in `scenarios.ts`.

**Interfaces:**
- Consumes: `population.hit`, `vehicleDamage`, `RagdollWorld`, and the `carBodies` already built in `step()`.
- Produces:

```ts
export function vehicleContact(car: CarBody, p: Pedestrian, dt: number): { normal: Vec3; closing: number; point: Vec3 } | null;
export function strikeCivilians(pop: PedestrianPopulation, cars: readonly (CarBody & { id: string; byPlayer: boolean })[], dt: number): void;
// SimSnapshot gains: civilianEvents: readonly CivilianEvent[]
// The cheat command gains: placeCivilian?: { x: number; z: number } -> AgentHarness.cheatPlaceCivilian(x, z): number (the id; paused 10 s)
```

- [ ] **Step 1: Write the failing scenarios.** Drive the real car at a placed civilian on a straight road.

```ts
// 'civilians: a 10 m/s hit hurts, a 20 m/s hit kills and adds one Heat'
//   10 m/s: alive, 150 - health within 5 of vehicleDamage(impact speed), Heat unchanged
//   20 m/s: dead, Heat +1 and Exposure +1, car speed drops by 2..10%. Masked: Heat +0, Exposure +0
// 'civilians: brushing past or nudging someone does no damage'
//   side contact at 15 m/s parallel, and a 2 m/s nudge: 'stumbling', health 150
// 'civilians: grinding on someone counts once a second and one Heat'   (Review Focus 5)
//   hold the car on one person for 4 s: at most 5 damaging hits; Heat rises by at most 1
// 'civilians: ambient traffic stops for someone lying in the lane'
//   a civilian down in a lane ahead of a driver: the car stops short, and moves on once they leave
```

- [ ] **Step 2: Run** the group. Expected: the four new scenarios fail.
- [ ] **Step 3: Implement.**
  - Call `strikeCivilians` just before `population.step`. `closing` is the car's velocity relative to the person, along the normal of the face the person was outside of one tick earlier (so a front hit stays a front hit at the corners). Someone lying down uses the car's ground speed and their joints instead.
  - A knockdown throws at `1.1 * closing` below 0.9 m and `0.7 * closing` above it, with a lift of `min(2.5, 0.12 * closing)`. That sweeps the legs, so people go over the bonnet. Take `75 * dv / car.mass` off the car.
  - `byPlayer` is true when the local player is the driver.
  - `groundAt` is the higher of the baked sidewalk height, where the cell is walkable, and `querySupportSurface(city, x, z, y - 0.9)`. The 0.9 keeps bodies from popping up onto decks.
  - `boxes` is `footColliders`. `seen` casts a ray from each observer at 1.6 m against `staticColliders`, within 150 m.
  - On a `killed` event with `byPlayer`, call `addCrimeHeat(1, 'Civilian killed!')`.
  - Give `traffic.step` an extra obstacle for everyone limp, down, rising, returning or dead: radius 0.9 lying, 0.4 standing.
- [ ] **Step 4: Run** the full `npm run test:scenarios`. Expected: all pass, including `traffic`.
- [ ] **Step 5: Commit** `feat: vehicles knock down civilians`.

### Task 5: Draw people from their joints

**Files:** Modify `src/game/render/pedestrianMeshes.ts`, `src/game/index.ts` (pass `poses.alpha`) and `src/game/harness/look/modelCatalog.ts`. Test in `scenarios.ts`.

**Interfaces:**
- Consumes: `Pedestrian`, `Ragdoll.points` and `prev`, `JOINTS`.
- Produces: `update(people, eye, time, alpha = 1)`, and look models `pedestrian:limp`, `pedestrian:rising`.

- [ ] **Step 1: Capture the "before"** walking images: `npm run look -- model pedestrian`, plus a street scene by day and night. Keep them in `agent-captures/`.
- [ ] **Step 2: Write the failing scenario.**

```ts
// 'civilians: the drawn body follows its joints without a pop'
//   read the instance matrices while a walker goes limp, settles and gets up, updating at 60 fps
//   no box centre moves more than 0.35 m in a frame beyond its joint's own movement; no NaN
//   instance count stays within capacity with 8 limp people; a replaced id leaves no stale pose
```

- [ ] **Step 3: Implement.** Split `draw` into two parts: one turns the walk cycle into the 15 joints, and one places the existing boxes on the bones between joints. Both walking and limp people use the second part, so outfits and detail ranges stay the same. Limp joints blend `prev → points` by `alpha`. Blend 0.12 s from the last drawn walking joints when going limp, and by `rise` through a crouch when getting up (push up from the front, sit up from the back). A stumble leans the torso along the push. The shadow follows the hips and widens when lying. `fade` is a per-instance attribute that discards pixels in a dither pattern. Drop poses for ids no longer present.
- [ ] **Step 4: Run** the `civilians` group, then repeat the Step 1 captures. Expected: the scenario passes and walking people look unchanged.
- [ ] **Step 5: Commit** `feat: draw limp and recovering civilians`.

### Task 6: Sound and captures

**Files:** Modify `src/game/audio/sfxBank.ts`, `src/game/index.ts` and `src/game/harness/look/record.ts`.

**Interfaces:**
- Consumes: `snap.civilianEvents`, `playGameSfx(id, volume)`, `cheatPlaceCivilian`.
- Produces: sound ids `body_thud` and `body_hit_car`; record loop `civilians`.

- [ ] **Step 1: Add the sounds** (use the earshot skill): `body_thud`, a dull low thump with a cloth scuff, under 0.4 s; `body_hit_car`, the same plus a short panel knock. Neither may sound wet or like a gunshot.
- [ ] **Step 2: Play them** once per new event `seq`. Volume is `clamp(speed / 12, 0.15, 1)`, fading to 0 at 60 m, with at most 3 per frame.
- [ ] **Step 3: Add the `civilians` loop:** a 10 m/s hit with the recovery, a 20 m/s hit, and a nudge, each from chase, side and low cameras.
- [ ] **Step 4: Run** `npm run look -- sound sfx:body_thud`, then the same for `body_hit_car`, then `npm run record -- civilians --fps60 --clip --gpu`, and again with `--hour=22`. Expected: both sounds render without clipping, and both videos show all three hits.
- [ ] **Step 5: Commit** `feat: body impact sounds and civilian captures`.

### Task 7: Performance, gates and review

- [ ] **Step 1: Measure** the mean `sim.step` time over 600 ticks with 50 civilians, with and without 8 ragdolls held awake, using a throwaway `tsx` script that isn't committed. Expected: under 1 ms added. If it is over, reduce the box lookups before anything else.
- [ ] **Step 2: Add** `ragdoll.ts`, `civilianHits.ts` and `civilianConfig.ts` to the codebase map in `AGENTS.md`.
- [ ] **Step 3: Run the gates:** `npm run typecheck`, `npm run verify:spatial`, `npm run build`, `npm run test:scenarios`. Expected: all pass with 0 errors.
- [ ] **Step 4: Blind review** (rule 7), from the Task 6 recordings only, by day and night. Ask whether the fall reads as a real body, whether the hit direction reads correctly, and whether anything pops, jitters or clips. Compare walking people before and after for "same or worse?". Pass at 90% confidence, 5 rounds at most.
- [ ] **Step 5: Attach** the screenshots, videos and sound previews to PR B, show Noah, and leave it a draft until Noah approves.
