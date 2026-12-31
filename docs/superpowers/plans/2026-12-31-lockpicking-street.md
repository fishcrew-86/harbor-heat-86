# Lockpicking the street reacts to: implementation plan

> **For agentic workers:** use superpowers:executing-plans to implement this task by task. Noah asked for the work to start straight away, so it is carried out in the same session.

**Goal:** make #901's lock quicker, forgiving once, noticed by witnesses (friends' picking too), and framed in the real door or till.

**Architecture:** the rules stay in `lockPick.ts`. Watching is a new module, `tamperWatch.ts`, that hands finished sightings to `Perception`. Two crew messages carry what a guest's game and the host's game must tell each other. The camera lean is a blend on top of the normal camera, so every way in and out eases.

**Tech stack:** TypeScript, Three.js, the crew server in `server/`, scenarios run by `npm run test:scenarios`.

**Spec:** `docs/superpowers/specs/2026-12-31-lockpicking-design.md`

## Global constraints
- 3 s in view to be reported, 2 s to drain. Scrape: 8 m. Clatter: 25 m. Lean: 0.25 s.
- `LIFT_PX` 200, `SET_SEC` 0.18, `TURN_SEC` 0.35. Pin counts and level widths unchanged.
- No changes to payouts, pick durability or skills.
- An older crew server must not break the game: it only loses the friend part.

## Review focus
1. A friend's report must never raise the host's Heat, including after the host reloads mid-call.
2. One picking session is one crime, however many people see it.
3. Tapping out and back in must not wipe the first slip.
4. Looking round and letting go brings the lock back into view.
5. A made-up `spotted` from someone who isn't the host does nothing.

### Task 1: the lock (`src/game/sim/lockPick.ts`, `lockPickScenarios.ts`)
**Produces:** `LockState.slips: number`; `LockNews` gains `'scrape'`; `startLock(id, kind, label, grade, seed, slips = 0)`; `LockPicking.start` seeds from the id alone.
- [ ] Tests: 3 pins under 6 s; first slip gives `scrape` and costs one set pin; second gives `slip` and all of them; same `order` and `level` after `stop` and `start`; the slip survives stepping away and is forgotten on `slip` or `open`.
- [ ] Implement, run `npx tsx src/game/harness/scenarios.ts "lock (#885)"`, commit.

### Task 2: being noticed (`tamperWatch.ts`, `perception.ts`, `pedestrians.ts`, `simulation.ts`)
**Produces:** `TamperWatch.step(dt, picking: { who: string | null; pos: Vec3 }[], agents, people, hour, world, report)`; `Perception.sighted(w, source, who, doing)`; `Perception.takeSpotted(): { who: string; level: number }[]`; `PedestrianPopulation.glance(at: Vec3, radius: number, sec: number)`.
- [ ] Tests: a passer-by facing you for 3 s calls; facing away, or stopping at 2 s, doesn't; a cop reports without a call; a scrape turns someone at 6 m and not at 12 m; two witnesses make one zone at level 1.
- [ ] Implement and commit.

### Task 3: friends (`server/{types,validators,crewRoom}.ts`, `crewLink.ts`, `roomSync.ts`, `simulation.ts`)
**Produces:** `{ type: 'lock_noise'; kind: 'scrape' | 'clatter' }` from a guest; `{ type: 'spotted'; to: string; level: number }` from the host, level 1 to 5.
- [ ] Tests over the real crew server: a guest seen for 3 s gets Heat and the host gets none; a guest's scrape turns a passer-by in the host's game; `spotted` from a non-host is ignored; bad kinds, ids and levels are refused.
- [ ] Implement and commit.

### Task 4: the lean (`lockPickView.ts`, `index.ts`)
**Produces:** `LockPickView.lean(camera, agent, spot, dt): boolean`, called right after `cameraRig.update`; true while your own body should be hidden.
- [ ] Capture day, night, till, both sides of a car and every lockable car. Check the minimap, walls and ghosted cars.
- [ ] New sound for the first slip, checked with `npm run look -- sound`.

### Task 5: checks
- [ ] Typecheck, spatial, build, all scenarios. Blind review. Noah picks a lock by hand.
