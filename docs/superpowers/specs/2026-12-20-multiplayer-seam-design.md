# Design Spec: Multiplayer-Ready Seam & Feature-Module Registry (Approach 1)

- **Date:** 2026-12-20
- **Status:** Approved (after builder check + blind code/game-dev review)
- **Roadmap Queue:** Queue 1 (`core-hub`) #2 in `docs/ROADMAP.md`
- **Related ADRs:** ADR-013 (Colyseus persistent town), ADR-025 (Town Clock vs. offline-paused timers)

---

## 1. Intent & Why

`src/game/sim/simulation.ts` (~4,200 lines) is currently a single-player hub file where nearly every gameplay feature edits `this.career`, `this.getLocalAgent()`, and `step()`. This causes two problems:
1. Two AI agents working in parallel constantly collide on `simulation.ts`.
2. Upcoming Phase 2 features (`#47` combat/heat, `#20` heists, `#3` street orders) would be written against single-player globals and then rewritten for Colyseus multiplayer (`#25`, ADR-013).

This design introduces a **thin multiplayer-ready seam** and a **feature-module registry** in one focused PR, keeping all existing scenarios green without rewriting all 342 legacy `this.career` references yet.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. Key player state by `playerId` (`players: Map<string, PlayerSession>`) while keeping `this.career` as a compatibility getter/setter for `localPlayerId`.
2. Add a typed `SimCommand` dispatch boundary (`sim.dispatchCommand(playerId, cmd)`).
3. Add a slim `SimFeatureModule` registry (`{ id, tick?, handleCommand?, reset? }`) proven on 1 real existing feature (`taxi`) so new features live in standalone `src/game/sim/*.ts` files with 1–2 registration lines in `simulation.ts`.
4. Split a **shared `TownClock`** (always ticking — never paused in Outskirts or by sleeping, ADR-025) from per-player personal day timers (`career.dayTimeSec`), and switch shared-world clock readers to `TownClock`.
5. Close determinism holes in `simulation.ts`, `economy.ts`, and `itemSystem.ts` using a seeded `SimRng` + reload-safe monotonic `SimIdGen` (persisting `nextIdSeq` in `schemaVersion: 2`).
6. Add `schemaVersion: 2` + pure, lossless `migrateCareerSave()` for future `localStorage` → Colyseus disk import (`#25`), and add a `WeakSet` guard inside `saveCareerToStorage` so non-local sessions can never overwrite Player 1's `localStorage`.

### Non-Goals
- Do NOT stand up Colyseus or delete `roomSync.ts` yet (`#25`).
- Do NOT rewrite all 342 legacy `this.career` / `getLocalAgent()` sites in `simulation.ts`.
- Do NOT touch PR `#412` (Curfew) — another agent is syncing it.
- Do NOT move `blockedBridgeIds` out of `CareerEconomyState` in this PR (flag as follow-up for `#25`).

### Anti-Goals
- Breaking any existing `test:scenarios` test or existing `localStorage` save.
- Adding heavy DI/event-bus frameworks — keep every abstraction tiny, plain TypeScript, and zero-dependency.

---

## 3. Approaches Considered

- **Approach 1 (Picked): Thin Seam + Module Registry.** Keeps `this.career` as a compatibility getter backed by `players.get(localPlayerId)`, adds `SimFeatureModule` hooks (proven by `taxi`), `TownClock`, deterministic RNG/IDs, and `schemaVersion: 2`. Gives 90% of the multiplayer + zero-conflict benefit with minimal blast radius.
- **Approach 2 (Rejected): Full 342-site `this.career` rewrite now.** High merge-conflict risk with `#412` and high regression risk before MVP gameplay loops are built.
- **Approach 3 (Rejected): Hooks + Clock/RNG only (defer `playerId` map to `#25`).** Forces Phase 2 features (`#47`, `#20`, `#3`) to be rewritten for `playerId` during `#25`.

---

## 4. Architecture & Interfaces

### 4.1 `src/game/sim/simClock.ts` (New, Standalone)
- **`TownClock`**: `{ timeSec: number; dayLengthSec: number; day: number }`
  - `createTownClock(dayLengthSec = 360, timeSec = 0, day = 1): TownClock`
  - `tickTownClock(clock: TownClock, dt: number): void` — unconditionally advances `timeSec += dt`, wrapping at `dayLengthSec` and incrementing `day`.
  - `townHours(clock: Pick<TownClock, 'timeSec' | 'dayLengthSec'>): number` (0..24, 6:00 AM at `timeSec = 0`, matching `gameHours`).
  - `formatTownClock(clock: Pick<TownClock, 'timeSec' | 'dayLengthSec'>): string` (matching `formatGameClock`).
- **`SimRng`**: Seeded mulberry32 PRNG (`next(): number` in `[0, 1)`, `int(max: number): number`), initialized from an optional numeric `seed` passed to `GameSimulation` (default `0x86_1986`).
- **`SimIdGen`**: Monotonic counter (`createIdGen(startSeq = 0)` → `{ nextId(prefix: string): string; readonly seq: number }`). On boot, initialized from `career.nextIdSeq ?? 0` (fresh sims start at `0` for determinism; saves persist `career.nextIdSeq = this.idGen.seq` so reloads never collide with saved `placed_*` / `pinv_*` / `order_*` / `freight_*` IDs).

### 4.2 `src/game/sim/playerSession.ts` (New, Standalone)
- **`PlayerSession`**:
  ```ts
  export interface PlayerSession {
    playerId: string;
    agentId: string;
    bayIndex: number;
    career: CareerEconomyState;
    online: boolean;
  }
  ```
- `GameSimulation` holds `public readonly players = new Map<string, PlayerSession>()` and `public readonly localPlayerId = 'local'`.
- `get career()` / `set career(c)` read/write `this.players.get(this.localPlayerId)!.career`.
- Methods: `getPlayer(playerId)`, `getPlayerAgent(playerId)`, `registerPlayer(session)` (automatically calls `markEphemeralCareer(session.career)` when `session.playerId !== this.localPlayerId`), `setPlayerOnline(playerId, online)`.
- During `step(dt)`: iterate `this.players.values()` for `tickCareerEconomy` **only when `session.online === true`**. Offline players skip personal timers while `townClock` keeps ticking. Non-local sessions pass a no-op `pushEvent` (preventing HUD spam on Player 1).

### 4.3 Save Schema v2 & `localStorage` Isolation (`types.ts`, `economy.ts`, `itemSystem.ts`)
- Add `SAVE_SCHEMA_VERSION = 2` and optional `schemaVersion?: number`, `nextIdSeq?: number` on `CareerEconomyState`.
- Add `markEphemeralCareer(state: CareerEconomyState): void` backed by a `WeakSet<CareerEconomyState>` inside `economy.ts`. `saveCareerToStorage(state)` immediately returns if `ephemeralCareers.has(state)` — guaranteeing non-local sessions can never overwrite `harbor_heat_save_v1`.
- Extract pure, lossless `migrateCareerSave(raw: Record<string, unknown>, fallbackBayIndex: number): CareerEconomyState`:
  - Merges partial v1 saves with defaults without dropping fields.
  - Preserves `heat`, `bustedTimer`, `blockedBridgeIds`, `activeRaid`, and saved `bayIndex` (if valid).
  - Stamps `schemaVersion: SAVE_SCHEMA_VERSION` if missing or `< 2`; preserves `schemaVersion > 2` and unknown keys as-is without downgrading.
- `loadCareerFromStorage(bayIndex, profile)` calls `migrateCareerSave`, overrides `bayIndex` from caller (preserving existing profile/bay behavior), and applies client-reload resets (`heat: 0`, `bustedTimer: 0`, `blockedBridgeIds: []`, `activeRaid: null`).
- Close determinism holes:
  - `economy.ts`: replace raw `Math.random()` in `tickCareerEconomy` front-raid trigger with `roll()`.
  - `economy.ts`: `startNextFreightJob` accepts optional `nextId?: (prefix: string) => string`.
  - `itemSystem.ts`: `spillOneItemOnImpact` accepts optional `roll: () => number = Math.random`.
  - `simulation.ts`: replace all 5 `Date.now()` / `Math.random()` ID generators (including `unpackDelivery` `order_*`) with `this.idGen.nextId(...)`; default `stopRoll`, `fleetRoll`, `hideoutRaidRoll` (and `fishing.roll`) to `() => this.rng.next()`; pass `() => this.rng.next()` to `launderAtFront` and `spillOneItemOnImpact`.

### 4.4 `TownClock` Caller Cutover Table
- **Switch to `TownClock` (shared world, exposed as `snap.townClock`):**
  - `src/game/index.ts` (`?hour=` sets `sim.townClock.timeSec` and `sim.career.dayTimeSec`; lighting & traffic headlights read `townHours(sim.townClock)`)
  - `src/game/render/hud.ts` (top-bar clock reads `formatTownClock(snap.townClock)`)
  - `src/game/render/burnerPhone.ts` (phone clock reads `formatTownClock(snap.townClock)`)
  - `src/game/sim/taxi.ts` (night shift demand reads `townHours(sim.townClock)`)
  - `src/game/sim/simulation.ts` (perception night sightlines read `townHours(this.townClock)`)
  - `src/game/modes/economy.ts` (`updateBridgeRoadblocks` accepts optional `townClock` for bridge rotation)
- **Keep on personal `career.dayTimeSec` (pauses in Outskirts & offline):**
  - `advanceWorkDay` (rent/debt/bill rollover), `hideoutRaidAtSec`, `FleetRun.step` (`clockPausedInOutskirts`).
- **Update existing world-clock scenarios:** `scenarios.ts` bridge-lockdown rotation & taxi night-shift tests advance `sim.townClock.timeSec` (keeping hideout pause test on `career.dayTimeSec`).

### 4.5 `src/game/sim/featureModule.ts` & Real Consumer (`taxi`)
- **`SimCommand`**: `{ type: string; payload?: unknown }`.
- **`SimContext`**:
  ```ts
  export interface SimContext {
    readonly city: CityConfig;
    readonly townClock: TownClock;
    readonly rng: SimRng;
    nextId(prefix: string): string;
    getPlayer(playerId: string): PlayerSession | undefined;
    getPlayerAgent(playerId: string): AgentState | undefined;
    pushEvent(playerId: string, text: string, tone?: 'info' | 'gold' | 'alert' | 'success'): void;
    readonly items: ItemEntity[];
    readonly vehicles: VehicleState[];
    readonly agents: AgentState[];
  }
  ```
  *(Live getters for `items`, `vehicles`, `agents` so references never go stale across `resetWorld()`.)*
- **`SimFeatureModule`**:
  ```ts
  export interface SimFeatureModule {
    readonly id: string;
    tick?(ctx: SimContext, dt: number): void;
    handleCommand?(ctx: SimContext, playerId: string, cmd: SimCommand): boolean;
    reset?(ctx: SimContext): void;
  }
  ```
- `GameSimulation` exposes `registerModule(mod)` and `dispatchCommand(playerId, cmd): boolean` (rejects unknown or offline players, short-circuits on first module returning `true`).
- `resetWorld()` resets `players` back to `localPlayerId` and calls `mod.reset?.(ctx)` on registered modules.
- **Real consumer proof:** Port `taxi` (`createTaxiModule(sim)`) onto `SimFeatureModule` (handling `tick` and `{ type: 'taxi', payload: TaxiAction }`), keeping `sim.taxiAction(action)` delegating through `this.dispatchCommand(this.localPlayerId, { type: 'taxi', payload: action })`.

---

## 5. Verification Plan
- New scenarios in `src/game/harness/scenarios.ts`:
  1. `TownClock` wrap/hours + same-seed `SimRng`/`SimIdGen` determinism + reload non-collision via `nextIdSeq`.
  2. v1 → v2 lossless `migrateCareerSave`, `schemaVersion > 2` preservation, and `markEphemeralCareer` `localStorage` isolation.
  3. 2-player online/offline personal timer split while `TownClock` ticks unconditionally, and non-local events/saves isolated from Player 1.
  4. `SimFeatureModule` `tick`/`handleCommand`/`reset` lifecycle, offline rejection, and `taxi` running via module dispatch.
- All 4 repo gates: `npm run typecheck`, `npm run verify:spatial`, `npm run build`, `npm run test:scenarios`.
