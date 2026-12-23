# Multiplayer-Ready Seam & Feature-Module Registry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a thin `playerId`-keyed session seam, shared `TownClock`, deterministic RNG/IDs, save schema v2 with `localStorage` isolation, and a slim `SimFeatureModule` registry (proven with `taxi`) so new Phase 2 features are written once for Colyseus (`#25`) without colliding on `simulation.ts`.

**Architecture:** Extract three small, zero-dependency modules (`simClock.ts`, `playerSession.ts`, `featureModule.ts`), wire them into `GameSimulation` while keeping `this.career` as a compatibility getter for `localPlayerId`, switch shared-world clock readers to `TownClock`, and protect `saveCareerToStorage` with an ephemeral `WeakSet`.

**Tech Stack:** TypeScript, Three.js, Vite, `tsx` headless scenario runner (`npm run test:scenarios`).

**Spec:** `docs/superpowers/specs/2026-12-20-multiplayer-seam-design.md`

## Global Constraints

- Zero new runtime dependencies (`package.json` stays `three`-only).
- Do NOT touch PR `#412` (Curfew) or delete `roomSync.ts` (that's `#25`).
- Do NOT rewrite all 342 legacy `this.career` / `getLocalAgent()` sites; keep `this.career` as a compatibility getter/setter backed by `players.get(localPlayerId)`.
- All 4 verification gates must pass: `npm run typecheck`, `npm run verify:spatial` (0 errors), `npm run build`, and `npm run test:scenarios`.
- Never commit `.wt-check.ps1` or local machine paths.

## Review Focus

1. **Reload ID collision:** Loading a saved career with `placed_1` and placing another item must generate `placed_2` (via persisted `nextIdSeq`), never colliding with `placed_1`. (Pinned in Task 3.)
2. **Player 2 overwriting Player 1's `localStorage`:** Registering a non-local `PlayerSession` and ticking it through a day rollover or raid must NOT write to `harbor_heat_save_v1`. (Pinned in Task 2 & Task 3.)
3. **Future `schemaVersion > 2` preservation:** Passing a v3 save with an unknown future field into `migrateCareerSave` must preserve `schemaVersion: 3` and the unknown key without downgrading. (Pinned in Task 2.)
4. **Offline player command rejection:** Calling `dispatchCommand(playerId, cmd)` for an unknown or `online: false` player must return `false` and never mutate state. (Pinned in Task 5.)
5. **Stale `SimContext` references after `resetWorld()`:** Calling `sim.resetWorld()` must invoke `mod.reset?.(ctx)` and `ctx.items` / `ctx.vehicles` / `ctx.agents` must reflect the freshly rebuilt arrays. (Pinned in Task 5.)

---

### Task 1: Standalone `TownClock`, `SimRng`, and `SimIdGen` (`simClock.ts`)

**Files:**
- Create: `src/game/sim/simClock.ts`
- Test: `src/game/harness/scenarios.ts`

**Interfaces:**
- Produces:
  - `export interface TownClock { timeSec: number; dayLengthSec: number; day: number; }`
  - `export function createTownClock(dayLengthSec?: number, timeSec?: number, day?: number): TownClock`
  - `export function tickTownClock(clock: TownClock, dt: number): void`
  - `export function townHours(clock: Pick<TownClock, 'timeSec' | 'dayLengthSec'>): number`
  - `export function formatTownClock(clock: Pick<TownClock, 'timeSec' | 'dayLengthSec'>): string`
  - `export interface SimRng { next(): number; int(max: number): number; }`
  - `export function createSimRng(seed?: number): SimRng`
  - `export interface SimIdGen { nextId(prefix: string): string; readonly seq: number; }`
  - `export function createIdGen(startSeq?: number): SimIdGen`

- [ ] **Step 1: Write the failing scenario test**

Add a scenario `'seam (#1): TownClock wrap, seeded SimRng determinism, and SimIdGen startSeq'` in `src/game/harness/scenarios.ts` asserting:
- `createTownClock(360, 359, 1)` → `tickTownClock(clock, 2)` wraps to `timeSec === 1`, `day === 2`, `townHours({ timeSec: 0, dayLengthSec: 360 }) === 6`, `formatTownClock({ timeSec: 0, dayLengthSec: 360 }) === '06:00'`.
- Two `createSimRng(12345)` instances produce identical 10-number sequences in `[0, 1)`, and `int(10)` stays in `[0, 9]`.
- `createIdGen(5)` yields `'placed_6'`, `'pinv_7'`, with `gen.seq === 7`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:scenarios -- "seam (#1)"`
Expected: FAIL (cannot resolve `../sim/simClock`).

- [ ] **Step 3: Implement `src/game/sim/simClock.ts`**

Implement `TownClock` helpers (matching `gameHours` / `formatGameClock` 6:00 AM epoch), mulberry32 `createSimRng(seed = 0x861986)`, and monotonic `createIdGen(startSeq = 0)` with `seq` getter.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:scenarios -- "seam (#1)"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game/sim/simClock.ts src/game/harness/scenarios.ts
git commit -m "feat(sim): add standalone TownClock, seeded SimRng, and SimIdGen"
```

---

### Task 2: Save Schema v2, Lossless `migrateCareerSave`, `localStorage` Isolation & `economy.ts`/`itemSystem.ts` Determinism

**Files:**
- Modify: `src/game/data/types.ts` (add `schemaVersion?: number` and `nextIdSeq?: number` to `CareerEconomyState`)
- Modify: `src/game/modes/economy.ts` (`SAVE_SCHEMA_VERSION = 2`, `markEphemeralCareer`, `migrateCareerSave`, `loadCareerFromStorage`, `saveCareerToStorage`, `tickCareerEconomy` front-raid `roll`, `startNextFreightJob` optional `nextId`)
- Modify: `src/game/sim/itemSystem.ts` (`spillOneItemOnImpact` optional `roll = Math.random`)
- Test: `src/game/harness/scenarios.ts`

**Interfaces:**
- Produces:
  - `export const SAVE_SCHEMA_VERSION = 2;`
  - `export function markEphemeralCareer(state: CareerEconomyState): void`
  - `export function migrateCareerSave(raw: Record<string, unknown>, fallbackBayIndex?: number): CareerEconomyState`
  - `startNextFreightJob(state, city, pushEvent, offerIndex?, nextId?: (prefix: string) => string)`
  - `spillOneItemOnImpact(agent, items, roll?: () => number)`

- [ ] **Step 1: Write the failing scenario test**

Add scenario `'seam (#2): schema v2 lossless migration, future version preservation, and ephemeral save isolation'` in `src/game/harness/scenarios.ts` asserting:
- `migrateCareerSave({ cleanCash: 100, heat: 3, bayIndex: 4 }, 1)` returns `schemaVersion === 2`, `cleanCash === 100`, `heat === 3`, `bayIndex === 4`.
- `migrateCareerSave({ schemaVersion: 3, cleanCash: 500, futureFlag: true } as any, 1)` preserves `schemaVersion === 3` and `(res as any).futureFlag === true`.
- Calling `markEphemeralCareer(p2)` and then `saveCareerToStorage(p2)` leaves Player 1's `harbor_heat_save_v1` in `localStorage` untouched.
- `spillOneItemOnImpact` with fixed `() => 0.25` produces identical `vel` across calls.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:scenarios -- "seam (#2)"`
Expected: FAIL (`migrateCareerSave` / `markEphemeralCareer` not exported).

- [ ] **Step 3: Implement schema v2, `markEphemeralCareer`, and determinism fixes**

- In `src/game/data/types.ts`: add `schemaVersion?: number;` and `nextIdSeq?: number;` to `CareerEconomyState`.
- In `src/game/modes/economy.ts`:
  - Export `SAVE_SCHEMA_VERSION = 2` and stamp it in `createInitialCareerState` and `saveCareerToStorage`.
  - Add `const ephemeralCareers = new WeakSet<CareerEconomyState>()` and `export function markEphemeralCareer(state: CareerEconomyState): void`; short-circuit `saveCareerToStorage` when `ephemeralCareers.has(state)`.
  - Extract pure lossless `migrateCareerSave(raw, fallbackBayIndex = 1)` preserving `heat`, `bustedTimer`, `blockedBridgeIds`, `activeRaid`, valid `raw.bayIndex`, and unknown keys / `schemaVersion > 2`.
  - Update `loadCareerFromStorage` to call `migrateCareerSave`, then apply caller `bayIndex` override and client-reload resets (`heat: 0`, `bustedTimer: 0`, `blockedBridgeIds: []`, `activeRaid: null`).
  - Replace raw `Math.random()` at front-raid trigger in `tickCareerEconomy` with `roll()`.
  - Add optional `nextId?: (prefix: string) => string` param to `startNextFreightJob`.
- In `src/game/sim/itemSystem.ts`: add `roll: () => number = Math.random` to `spillOneItemOnImpact`.

- [ ] **Step 4: Run test and regression check**

Run: `npm run test:scenarios -- "seam (#2)"` and `npm run test:scenarios -- "save migration"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game/data/types.ts src/game/modes/economy.ts src/game/sim/itemSystem.ts src/game/harness/scenarios.ts
git commit -m "feat(economy): add save schema v2, ephemeral save isolation, and deterministic rolls"
```

---

### Task 3: `PlayerSession` Map & `GameSimulation` Multi-Player / Deterministic Seam

**Files:**
- Create: `src/game/sim/playerSession.ts`
- Modify: `src/game/sim/simulation.ts`
- Test: `src/game/harness/scenarios.ts`

**Interfaces:**
- Consumes: `simClock.ts` (`TownClock`, `SimRng`, `SimIdGen`), `economy.ts` (`markEphemeralCareer`, `startNextFreightJob`), `itemSystem.ts` (`spillOneItemOnImpact`).
- Produces:
  - `export interface PlayerSession { playerId: string; agentId: string; bayIndex: number; career: CareerEconomyState; online: boolean; }`
  - On `GameSimulation`: `players: Map<string, PlayerSession>`, `localPlayerId`, `townClock`, `rng`, `idGen`, `get/set career`, `getPlayer(playerId)`, `getPlayerAgent(playerId)`, `registerPlayer(session)`, `setPlayerOnline(playerId, online)`, `nextId(prefix)`.

- [ ] **Step 1: Write the failing scenario test**

Add scenario `'seam (#3): multi-player online/offline timers, TownClock independence, and reload ID non-collision'` in `src/game/harness/scenarios.ts` asserting:
- Registering a second player `p2` with `online: false` and stepping `sim`: `sim.townClock.timeSec` advances unconditionally (even when local player is in Outskirts), `p1` (online & outside Outskirts) advances `dayTimeSec`, `p2` (offline) does NOT advance `dayTimeSec` and never writes to `localStorage`.
- Two `new GameSimulation('det', undefined, HARBOR_CITY, undefined, 1, 4242)` instances produce identical `rng.next()` and `nextId('order')` sequences.
- Saving a career after `nextId('placed')` persists `nextIdSeq`, and a reloaded `GameSimulation` yields a strictly higher ID (`placed_2` > `placed_1`).

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:scenarios -- "seam (#3)"`
Expected: FAIL (`registerPlayer` / `townClock` / `nextId` missing).

- [ ] **Step 3: Implement `src/game/sim/playerSession.ts` and wire into `GameSimulation`**

- Create `src/game/sim/playerSession.ts` exporting `PlayerSession`.
- In `src/game/sim/simulation.ts`:
  - Add optional `seed?: number` parameter to `GameSimulation` constructor; initialize `this.rng = createSimRng(seed)`, `this.townClock = createTownClock(...)`, `this.idGen = createIdGen(career.nextIdSeq ?? 0)`.
  - Replace `public career!: CareerEconomyState` field with `players = new Map<string, PlayerSession>()`, `localPlayerId = 'local'`, and `get career()` / `set career(c)`.
  - Implement `getPlayer`, `getPlayerAgent`, `registerPlayer` (calls `markEphemeralCareer` for non-local sessions), `setPlayerOnline`, and `nextId(prefix)` (syncing `this.career.nextIdSeq = this.idGen.seq`).
  - Replace all 5 `Date.now()` / `Math.random()` ID generators (`order_*`, `pinv_*`, `placed_*`) with `this.nextId(...)`; default `stopRoll`, `fleetRoll`, `hideoutRaidRoll`, and `fishing.roll` to `() => this.rng.next()`; pass `() => this.rng.next()` to `launderAtFront` and `spillOneItemOnImpact`, and `p => this.nextId(p)` to `startNextFreightJob`.
  - In `step(dt)`: always call `tickTownClock(this.townClock, dt)`; iterate `this.players.values()` and run `tickCareerEconomy` only for `session.online === true` (using each player's agent position for `inOutskirts`, defaulting `false` if no agent; passing `() => {}` for `pushEvent` on non-local sessions).

- [ ] **Step 4: Run test and verify zero `Date.now()` / raw `Math.random()` remain in `simulation.ts` & `economy.ts`**

Run: `npm run test:scenarios -- "seam (#3)"` and `Select-String -Path src/game/sim/simulation.ts,src/game/modes/economy.ts -Pattern "Date\.now|Math\.random"`
Expected: PASS; only default parameter fallbacks (if any) in `economy.ts`, zero `Date.now()` in sim logic.

- [ ] **Step 5: Commit**

```bash
git add src/game/sim/playerSession.ts src/game/sim/simulation.ts src/game/harness/scenarios.ts
git commit -m "feat(sim): add PlayerSession map, TownClock ticking, and deterministic IDs/RNG"
```

---

### Task 4: `TownClock` Shared-World Caller Cutover

**Files:**
- Modify: `src/game/sim/simulation.ts` (add `townClock: TownClock` to `SimSnapshot`; perception night check uses `townHours(this.townClock)`)
- Modify: `src/game/modes/economy.ts` (`updateBridgeRoadblocks` accepts optional `townClock`)
- Modify: `src/game/index.ts` (`?hour=` updates `townClock` + `career.dayTimeSec`; lighting & traffic read `townHours(sim.townClock)`)
- Modify: `src/game/render/hud.ts` (top-bar clock reads `formatTownClock(snap.townClock)`)
- Modify: `src/game/render/burnerPhone.ts` (phone clock reads `formatTownClock(snap.townClock)`)
- Modify: `src/game/sim/taxi.ts` (night shift demand reads `townHours(sim.townClock)`)
- Modify: `src/game/harness/scenarios.ts` (update bridge-lockdown rotation & taxi night-shift tests to set `sim.townClock.timeSec`)

**Interfaces:**
- Consumes: `simClock.ts` (`TownClock`, `townHours`, `formatTownClock`).
- Produces: `SimSnapshot.townClock: TownClock`.

- [ ] **Step 1: Write the failing scenario test**

Add scenario `'seam (#4): TownClock drives shared world hours while Outskirts pauses personal dayTimeSec'` in `src/game/harness/scenarios.ts` asserting:
- Standing inside the Outskirts hideout and waiting 10s advances `h.sim.getSnapshot().townClock.timeSec` by ~10s while `h.sim.career.dayTimeSec` stays at `0`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:scenarios -- "seam (#4)"`
Expected: FAIL (`townClock` missing on `SimSnapshot`).

- [ ] **Step 3: Cut over shared-world clock callers to `TownClock`**

- Expose `townClock` on `SimSnapshot` (cloned snapshot `{ ...this.townClock }`).
- Switch `index.ts`, `hud.ts`, `burnerPhone.ts`, `taxi.ts`, `simulation.ts` (perception), and `updateBridgeRoadblocks` to `TownClock` / `townHours` / `formatTownClock`.
- Update `scenarios.ts` bridge-lockdown rotation & taxi night-shift tests to advance `sim.townClock.timeSec` alongside `career.dayTimeSec`.

- [ ] **Step 4: Run tests**

Run: `npm run test:scenarios -- "seam (#4)"`, `npm run test:scenarios -- "night-cab"`, `npm run test:scenarios -- "printers"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/game/sim/simulation.ts src/game/modes/economy.ts src/game/index.ts src/game/render/hud.ts src/game/render/burnerPhone.ts src/game/sim/taxi.ts src/game/harness/scenarios.ts
git commit -m "feat(clock): wire shared TownClock to lighting, HUD, phone, taxi, perception, and bridges"
```

---

### Task 5: `SimFeatureModule` Registry & Real Consumer (`taxi`)

**Files:**
- Create: `src/game/sim/featureModule.ts`
- Modify: `src/game/sim/taxi.ts` (export `createTaxiModule(sim)` implementing `SimFeatureModule`)
- Modify: `src/game/sim/simulation.ts` (`registerModule`, `dispatchCommand`, `createModuleContext` with live getters, `step()` module tick loop, `resetWorld()` calling `mod.reset?.(ctx)`, register `createTaxiModule(this)` and delegate `taxiAction` via `dispatchCommand`)
- Test: `src/game/harness/scenarios.ts`

**Interfaces:**
- Consumes: `simClock.ts`, `playerSession.ts`.
- Produces:
  - `export interface SimCommand { type: string; payload?: unknown; }`
  - `export interface SimContext { readonly city: CityConfig; readonly townClock: TownClock; readonly rng: SimRng; nextId(prefix: string): string; getPlayer(playerId: string): PlayerSession | undefined; getPlayerAgent(playerId: string): AgentState | undefined; pushEvent(playerId: string, text: string, tone?: 'info' | 'gold' | 'alert' | 'success'): void; readonly items: ItemEntity[]; readonly vehicles: VehicleState[]; readonly agents: AgentState[]; }`
  - `export interface SimFeatureModule { readonly id: string; tick?(ctx: SimContext, dt: number): void; handleCommand?(ctx: SimContext, playerId: string, cmd: SimCommand): boolean; reset?(ctx: SimContext): void; }`

- [ ] **Step 1: Write the failing scenario test**

Add scenario `'seam (#5): SimFeatureModule lifecycle, offline command rejection, live resetWorld getters, and taxi module'` in `src/game/harness/scenarios.ts` asserting:
- Registering a module receives `tick(ctx, dt)`, handles `dispatchCommand('local', { type: 'ping' })` returning `true`, and rejects unknown (`'ghost'`) and offline (`p2` with `online: false`) players returning `false`.
- Calling `sim.resetWorld()` calls `mod.reset(ctx)`, and `ctx.items` / `ctx.vehicles` / `ctx.agents` match `sim.items` / `sim.vehicles` / `sim.agents` by reference (`===`) after reset.
- `sim.dispatchCommand('local', { type: 'taxi', payload: 'buy' })` routes through the registered `taxi` module cleanly.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:scenarios -- "seam (#5)"`
Expected: FAIL (`registerModule` / `dispatchCommand` not defined).

- [ ] **Step 3: Implement `src/game/sim/featureModule.ts`, wire into `GameSimulation`, and port `taxi`**

- Create `src/game/sim/featureModule.ts` with `SimCommand`, `SimContext`, `SimFeatureModule`.
- In `src/game/sim/taxi.ts`: export `createTaxiModule(sim: GameSimulation): SimFeatureModule` implementing `tick` (calls `stepTaxi(sim, dt)`), `handleCommand` (handles `cmd.type === 'taxi'`), and `reset` (`sim.taxi = null`).
- In `src/game/sim/simulation.ts`: add `private readonly modules: SimFeatureModule[] = []`, `createModuleContext()` using live getters for `items`/`vehicles`/`agents`, `registerModule(mod)`, `dispatchCommand(playerId, cmd)` (returns `false` for unknown or offline players, short-circuits on first `true`), tick modules at the end of `step(dt)`, call `mod.reset?.(ctx)` in `resetWorld()`, register `createTaxiModule(this)` in constructor, and route `taxiAction(action)` through `dispatchCommand(this.localPlayerId, { type: 'taxi', payload: action })`.

- [ ] **Step 4: Run all 4 repo verification gates**

Run:
- `npm run typecheck`
- `npm run verify:spatial`
- `npm run build`
- `npm run test:scenarios`

Expected: All 4 pass with 0 errors and all scenarios passing.

- [ ] **Step 5: Commit**

```bash
git add src/game/sim/featureModule.ts src/game/sim/taxi.ts src/game/sim/simulation.ts src/game/harness/scenarios.ts
git commit -m "feat(sim): add SimFeatureModule registry and port taxi as first module"
```
