# Harbor Gem Exchange Robbery: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkboxes.

**Goal:** Make the Gem Exchange a playable, shared robbery: cases, drill, alarm, guards, police inside, closing and reopening.

**Architecture:** One serialisable `StoreState`, changed only by the host through `StoreHeist.act()` and `StoreHeist.step()`.
Players (the host included) send acts; the host answers with numbered grants inside the state. Guards and officers are ordinary
`AgentState`s, so bullets, police sight and drawing already work on them. The renderer only reads the state.

**Tech Stack:** TypeScript, Three.js, Baku (Blender) models, CC0 recordings.

**Spec:** `docs/superpowers/specs/2026-12-24-jewelry-robbery-design.md`

## Global Constraints
- Drill 60 s, fit hold 1.5 s, 1 or 2 jams, restart hold 3 s. Cut hold 3 s. Tray hold 1.5 s. Tie hold 2 s.
- Warning 12 s; a jammer adds 30 s once. Officers about 25 s after the bell. Empty for 60 s closes it if no bell rang. Reopens after 600 s.
- $900 small pieces x 6 cases, 2 trays of $4,000, safe $9,000. Wire Cutters $900 clean or $700 dirty.
- Belt: three tools, Mask not counted. Positions are Site nodes (rule 5). Sim is deterministic: `ctx` rng only.
- The four gates pass; blind review at 90% or more.

## Review Focus
- Two players take the same tray in the same moment: exactly one gets it.
- A newcomer with the lowest peer id becomes host: the robbery in progress survives.
- A player is inside as the store wants to close, or walks out of a closed store: never trapped.
- A player is busted or drives off mid-hold, mid-carry or with the drill running: nothing duplicates or sticks.
- Old saves: mask plus three tools on the belt, no `cutters` key.

## Tasks

### Task 1: Belt and Wire Cutters
**Files:** `data/types.ts`, `data/itemConfig.ts`, `modes/economy.ts`, `net/remotePeerState.ts`, `sim/simulation.ts`, `sim/storefront.ts`, `render/hud.ts`, `render/itemScreenIcons.ts`; scenarios in `harness/storeHeistScenarios.ts`.
**Produces:** `UtilityToolId` gains `'cutters'`; `equippedTools(belt)` never lists the Mask.
- [ ] Failing scenario: mask, drill, jammer and cutters all fit; a fourth tool is refused; an old save without `cutters` loads.
- [ ] Implement, pass, commit.

### Task 2: Building data and doors
**Files:** `data/jewelryExchange.ts`, `data/jewelryHeist.ts` (new), `sim/doors.ts`, `render/doorMeshes.ts`.
**Produces:** `GEM_HEIST` (cases, safe, box spots, walk graph, times, pay); `DoorState.locked?: boolean`; swing doors front, side, alley and roof; vault door at `breach`.
- [ ] Failing scenario: a locked door stops you from outside and lets you out from inside; every entry still reaches upstairs.
- [ ] Implement, `verify:spatial` 0 errors, commit.

### Task 3: Robbery rules
**Files:** `sim/storeHeist.ts` (new).
**Produces:** `StoreState`, `StoreAct`, `class StoreHeist { state; act(from, act); step(dt, world); target(local); press(); }`.
- [ ] Failing scenarios: smash and take once, tray to bag, drill alone, jam, restart, safe, alarm 12 s, jammer +30 s, wires before, during and after, close and reopen with a new box spot.
- [ ] Implement, hook into `simulation.ts` ([E], hold, bullets, prompt, tick, reset, snapshot), pass, commit.

### Task 4: Guards and officers
**Files:** `sim/storeCrew.ts` (new), `sim/simulation.ts`, `sim/perception.ts` (`alarm(pos)`), `sim/policeFleet.ts` (skip store officers).
**Produces:** `class StoreCrew { step(dt, world) }`, player damage with recovery, `AgentState.pose?: 'handsUp' | 'tied'`.
- [ ] Failing scenarios: spotted, hold up and tie, walk-off, shot guard, player shot down is Busted, officers seize bags, pull the drill, shut the safe, leave.
- [ ] Implement, pass, commit.

### Task 5: Sharing
**Files:** `net/roomSync.ts`, `server/types.ts`, `server/validators.ts`, `server/crewRoom.ts`.
**Produces:** messages `store_act` (player to host) and `store` (host to all, `forPeer` for newcomers). A state with a lower `rev` is ignored.
- [ ] Failing scenarios: two sims share one robbery, race for one tray, late joiner, host leaves, crew server forwards, stores and rejects bad input.
- [ ] Implement, pass, commit.

### Task 6: Models, drawing and sound
**Files:** `art/baku/heist.js`, `src/assets/models/{drill,safe,alarmBox,jewelryBag}.glb`, `render/storeHeistFx.ts` (new), `render/jewelryInterior.ts`, `render/entityMeshes.ts`, `art/sounds/heist.py`, `src/assets/sounds/heist/*.ogg`, `audio/heistSounds.ts`, `index.ts`, `render/hud.ts`.
- [ ] Models and look sheets. Cases, shards, safe door, turning bit, screen, smoke, box, bell light, CLOSED signs, countdown, hit flash.
- [ ] Sounds from CC0 recordings. Commit.

### Task 7: Prove it
- [ ] Four gates. Real key-press playtest from alley to Hideout. Frame times before and after.
- [ ] Media, blind review (5 rounds at most), PR body, `work:ready`.
